import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig, NfseEnvironment } from '@config/app-config';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import {
  CertificateError,
  CertificateMaterial,
} from '@shared/certificate/certificate.port';
import { RevocationAssessment } from '@shared/certificate/revocation';
import {
  REVOCATION_MONITOR,
  RevocationMonitor,
} from '@shared/certificate/revocation-monitor';
import { CLOCK_MONITOR, ClockMonitor } from '@shared/sefin/clock';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';
import {
  RESTORE_REPOSITORY,
  RestoreRecord,
  RestoreRepository,
} from '@shared/settings/store/restore.repository';
import { LockHold } from '@shared/settings/store/session-lock';
import {
  PendingTransmissions,
  SETTINGS_REPOSITORY,
  SettingsRepository,
  StoredSettings,
} from '@shared/settings/store/settings.repository';
import { SettingsLock } from '@shared/settings/store/settings-lock';

import { KeyIdentity } from '@modules/access/domain/access.types';
import {
  CONNECTIVITY_SERVICE,
  ConnectivityProber,
  PROBE_DPS_ID,
} from '@modules/connectivity/domain/connectivity.types';

import {
  confirmsDocument,
  ProductionChecklist,
  productionChecklist,
} from '../domain/production-checklist';
import {
  CertificateCheckView,
  EnvironmentChange,
  EnvironmentChangeView,
  LocalStatusView,
  RestoreView,
  SETTINGS_MANAGEMENT_ERROR,
  SettingsManagementError,
} from '../domain/settings.types';
import { assertLocalMode } from '../domain/settings-rules';

import { LocalSettingsService } from './local-settings.service';

const PRODUCTION: NfseEnvironment = 'production';

function restoreView(restore: RestoreRecord): RestoreView {
  return {
    restoredAt: restore.restoredAt.toISOString(),
    backupCreatedAt: restore.backupCreatedAt.toISOString(),
    numberingDecision: restore.numberingDecision,
    decidedSeries: restore.decidedSeries,
    decidedAt: restore.decidedAt?.toISOString() ?? null,
  };
}
const PRODUCTION_PATH = 'production';

type CertificateLoad =
  | { material: CertificateMaterial; problem: null }
  | { material: null; problem: CertificateError['code'] };

@Injectable()
export class ProductionService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
    @Inject(NFSE_SETTINGS) private readonly nfse: NfseSettingsProvider,
    @Inject(REVOCATION_MONITOR)
    private readonly revocation: RevocationMonitor,
    @Inject(CLOCK_MONITOR) private readonly clock: ClockMonitor,
    @Inject(CONNECTIVITY_SERVICE)
    private readonly connectivity: ConnectivityProber,
    private readonly localSettings: LocalSettingsService,
    private readonly lock: SettingsLock,
    @Inject(RESTORE_REPOSITORY)
    private readonly restores: RestoreRepository,
  ) {}

  async status(): Promise<LocalStatusView> {
    const [settings, loaded, stored, restore] = await Promise.all([
      this.localSettings.view(),
      this.loadCertificate(),
      this.settings.read(),
      this.restores.latest(),
    ]);
    const revocation = this.revocationOf(loaded);

    return {
      settings,
      certificateProblem: loaded.problem,
      revocation,
      clock: this.clock.assessment(),
      productionSefinCheckedAt:
        stored.productionSefinCheckedAt?.toISOString() ?? null,
      productionChecklist: this.checklist(stored, loaded, revocation, restore),
      backup: {
        lastManualBackupAt: stored.lastManualBackupAt?.toISOString() ?? null,
      },
      restore: restore ? restoreView(restore) : null,
    };
  }

  async checkCertificate(
    environment: NfseEnvironment | undefined,
  ): Promise<CertificateCheckView> {
    const loaded = await this.loadCertificate();
    if (!loaded.material) {
      return {
        certificateProblem: loaded.problem,
        sefin: null,
        revocation: null,
      };
    }

    const revocation =
      (await this.revocation.refreshNow()) ??
      this.revocation.assessment(loaded.material.digest);
    const probe = await this.connectivity.probeSefin(PROBE_DPS_ID, environment);
    if (
      this.config.local &&
      probe.environment === PRODUCTION &&
      probe.certificateAccepted
    ) {
      await this.settings.saveProductionSefinCheck({
        digest: loaded.material.digest,
        checkedAt: new Date(),
      });
    }

    return {
      certificateProblem: null,
      sefin: {
        environment: probe.environment,
        accepted: probe.certificateAccepted,
        diagnostic: probe.diagnostic,
      },
      revocation,
    };
  }

  async changeEnvironment(
    identity: KeyIdentity,
    change: EnvironmentChange,
  ): Promise<EnvironmentChangeView> {
    assertLocalMode(this.config.mode);
    const pendingTransmissions = await this.lock.run((hold) =>
      this.applyEnvironment(identity, change, hold),
    );
    return { ...(await this.status()), pendingTransmissions };
  }

  private async applyEnvironment(
    identity: KeyIdentity,
    change: EnvironmentChange,
    hold: LockHold,
  ): Promise<PendingTransmissions | null> {
    if (change.environment !== PRODUCTION) {
      await hold.assertHeld();
      return this.settings.useRestricted();
    }

    if (!hasPermission(identity, PERMISSION.ENABLE_PRODUCTION)) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.NOT_AUTHORIZED,
      );
    }

    const stored = await this.settings.read();
    if (!stored.issuer) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.ISSUER_NOT_CONFIGURED,
      );
    }
    if (
      !confirmsDocument(stored.issuer.document, change.confirmDocument ?? '')
    ) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.CONFIRMATION_MISMATCH,
      );
    }

    const loaded = await this.loadCertificate();
    const checklist = this.checklist(
      stored,
      loaded,
      this.revocationOf(loaded),
      await this.restores.latest(),
    );
    if (!checklist.ready) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.PRODUCTION_NOT_READY,
        checklist.missing.map((condition) => ({
          path: PRODUCTION_PATH,
          code: condition,
          message: condition,
        })),
      );
    }

    await hold.assertHeld();
    await this.settings.enableProduction({
      enabledBy: identity.id,
      enabledAt: new Date(),
    });
    return null;
  }

  private checklist(
    stored: StoredSettings,
    loaded: CertificateLoad,
    revocation: RevocationAssessment | null,
    restore: RestoreRecord | null,
  ): ProductionChecklist {
    return productionChecklist({
      numberingDecided: restore === null || restore.numberingDecision !== null,
      certificateDigest: loaded.material?.digest ?? null,
      revocation,
      productionSefinDigest: stored.productionSefinDigest,
      fiscalProfileComplete: stored.issuer !== null,
      clock: this.clock.assessment(),
    });
  }

  private revocationOf(loaded: CertificateLoad): RevocationAssessment | null {
    return loaded.material
      ? this.revocation.assessment(loaded.material.digest)
      : null;
  }

  private async loadCertificate(): Promise<CertificateLoad> {
    try {
      return { material: await this.nfse.credential(), problem: null };
    } catch (error) {
      if (error instanceof CertificateError) {
        return { material: null, problem: error.code };
      }
      throw error;
    }
  }
}
