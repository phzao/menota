import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_CONFIG, APP_MODE, AppConfig } from '@config/app-config';

import { CertificateError } from '@shared/certificate/certificate.port';
import { expiresWithin } from '@shared/certificate/certificate-checks';
import {
  isCertificateFile,
  newCertificateFile,
} from '@shared/certificate/certificate-file';
import { CertificateInspector } from '@shared/certificate/certificate-inspector';
import {
  assertPfxSize,
  CERTIFICATE_PASSWORD_CONTEXT,
} from '@shared/certificate/certificate-source';
import { seal } from '@shared/crypto/secret-box';
import { DEFAULT_DPS_SERIES } from '@shared/fiscal/dps-series';
import {
  SECRET_FILE_STORE,
  SecretFileStore,
} from '@shared/secrets/secret-file.store';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';
import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '@shared/settings/store/current-issuer';
import { LockHold } from '@shared/settings/store/session-lock';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
  StoredCertificate,
  StoredSettings,
} from '@shared/settings/store/settings.repository';
import { SettingsLock } from '@shared/settings/store/settings-lock';

import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '@modules/access/domain/ports/contributor.repository';
import {
  CERTIFICATE_WARNING,
  CertificateDetails,
} from '@modules/certificate/domain/certificate-status';
import {
  IssuerProfileInput,
  validateIssuerProfile,
} from '@modules/issuer/domain/issuer-profile-input';

import {
  CertificateUpload,
  SETTINGS_MANAGEMENT_ERROR,
  SettingsManagementError,
  SettingsView,
} from '../domain/settings.types';
import {
  assertLocalMode,
  clearsCertificate,
  decodeBase64,
  isDocumentChangeLocked,
  issuerDocumentChange,
} from '../domain/settings-rules';

const PROBLEM_PATH = 'issuer';
const CERTIFICATE_PATH = 'certificate';

function storedDetails(certificate: StoredCertificate): CertificateDetails {
  const validTo = certificate.validTo.toISOString();
  return {
    subject: certificate.subject,
    issuer: certificate.issuer,
    validFrom: certificate.validFrom.toISOString(),
    validTo,
    digest: certificate.digest,
    warnings: expiresWithin({ validTo }, new Date())
      ? [CERTIFICATE_WARNING.EXPIRES_SOON]
      : [],
  };
}

@Injectable()
export class LocalSettingsService {
  private readonly logger = new Logger(LocalSettingsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
    @Inject(CURRENT_ISSUER) private readonly issuer: CurrentIssuer,
    @Inject(NFSE_SETTINGS) private readonly nfse: NfseSettingsProvider,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
    @Inject(SECRET_FILE_STORE) private readonly files: SecretFileStore,
    private readonly inspector: CertificateInspector,
    private readonly lock: SettingsLock,
  ) {}

  async view(): Promise<SettingsView> {
    const local = this.config.mode === APP_MODE.LOCAL;
    const [configuration, issuer, stored, activity] = await Promise.all([
      this.nfse.configuration(),
      this.issuer.current(),
      local ? this.settings.read() : Promise.resolve(null),
      this.settings.hasFiscalActivity(),
    ]);

    const contributor = issuer
      ? await this.contributors.findByDocument(issuer.document)
      : null;

    return {
      mode: this.config.mode,
      editable: local,
      environment: configuration.environment,
      issuer,
      contributorId: contributor?.id ?? null,
      issuerDocumentLocked: issuer !== null && activity,
      dpsSeries: stored?.dpsSeries ?? DEFAULT_DPS_SERIES,
      certificate: stored?.certificate
        ? storedDetails(stored.certificate)
        : null,
      production: {
        enabled: configuration.productionIssuanceEnabled,
        enabledAt: stored?.productionEnabledAt?.toISOString() ?? null,
      },
    };
  }

  saveCompany(input: IssuerProfileInput): Promise<SettingsView> {
    return this.lock.run((hold) => this.saveCompanyLocked(input, hold));
  }

  saveCertificate(upload: CertificateUpload): Promise<SettingsView> {
    return this.lock.run((hold) => this.saveCertificateLocked(upload, hold));
  }

  private async saveCompanyLocked(
    input: IssuerProfileInput,
    hold: LockHold,
  ): Promise<SettingsView> {
    this.assertLocal();
    const validation = validateIssuerProfile(input);
    if (validation.problem !== null) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.INVALID_PROFILE,
        [{ path: PROBLEM_PATH, code: 'custom', message: validation.problem }],
      );
    }

    const current = await this.settings.read();
    const change = issuerDocumentChange(current.issuer, validation.profile);
    if (
      isDocumentChangeLocked(change, await this.settings.hasFiscalActivity())
    ) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.DOCUMENT_LOCKED,
      );
    }

    await hold.assertHeld();
    await this.contributors.upsertByDocument(validation.profile.document);
    const clearCertificate = clearsCertificate(change);
    await this.settings.saveIssuer({
      issuer: validation.profile,
      clearCertificate,
    });
    if (clearCertificate) await this.removeUnreferencedCertificates();
    return this.view();
  }

  private async saveCertificateLocked(
    upload: CertificateUpload,
    hold: LockHold,
  ): Promise<SettingsView> {
    this.assertLocal();
    const local = this.config.local;
    const stored: StoredSettings = await this.settings.read();
    if (!local || !stored.issuer) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.ISSUER_NOT_CONFIGURED,
      );
    }

    const pfx = decodeBase64(upload.pfxBase64);
    if (!pfx) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.INVALID_CERTIFICATE_FILE,
      );
    }

    const inspected = await this.inspect(pfx, upload.password, stored);
    const file = await this.storeCertificateFile(pfx);
    await hold.assertHeld();
    // A failure here may hide a commit, so the new file is kept either way.
    await this.settings.saveCertificate({
      file,
      passwordSealed: seal(
        upload.password,
        local.encryptionKey,
        CERTIFICATE_PASSWORD_CONTEXT,
      ),
      digest: inspected.material.digest,
      subject: inspected.certificate.subject.replace(/\n/g, ', '),
      issuer: inspected.certificate.issuer.replace(/\n/g, ', '),
      validFrom: new Date(inspected.certificate.validFrom),
      validTo: new Date(inspected.certificate.validTo),
      savedAt: new Date(),
    });
    await this.removeUnreferencedCertificates();
    return this.view();
  }

  private async storeCertificateFile(pfx: Buffer): Promise<string> {
    const file = newCertificateFile();
    await this.files.write(file, pfx);
    const written = await this.files.read(file);
    if (!written?.equals(pfx)) {
      await this.files.remove(file);
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.CERTIFICATE_NOT_STORED,
      );
    }
    return file;
  }

  // The settings are already saved, so a failure only delays the cleanup.
  private async removeUnreferencedCertificates(): Promise<void> {
    try {
      const current = (await this.settings.read()).certificate?.file;
      const unreferenced = (await this.files.list()).filter(
        (name) => isCertificateFile(name) && name !== current,
      );
      for (const name of unreferenced) await this.files.remove(name);
    } catch {
      this.logger.warn(
        'Previous certificate files were not removed; the next change tries again',
      );
    }
  }

  private async inspect(pfx: Buffer, password: string, stored: StoredSettings) {
    try {
      assertPfxSize(pfx);
      return await this.inspector.inspect(
        pfx,
        password,
        stored.issuer?.document ?? null,
      );
    } catch (error) {
      if (!(error instanceof CertificateError)) throw error;
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.CERTIFICATE_REJECTED,
        [{ path: CERTIFICATE_PATH, code: error.code, message: error.code }],
      );
    }
  }

  private assertLocal(): void {
    assertLocalMode(this.config.mode);
  }
}
