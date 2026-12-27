import { Injectable } from '@nestjs/common';
import { and, count, eq, gt, SQL, sql } from 'drizzle-orm';

import { NFSE_ENVIRONMENTS } from '@config/app-config';

import { Database, DatabaseConnection } from '@shared/db/database.module';
import {
  nfseEvents,
  nfseOperations,
  nfseSettings,
  SETTINGS_ROW_ID,
} from '@shared/db/schema';
import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';
import { DEFAULT_DPS_SERIES } from '@shared/fiscal/dps-series';

import { NEW_CONFIGURATION_REVISION } from './configuration-revision';
import {
  decodeIssuerProfile,
  encodeIssuerProfile,
} from './issuer-profile.codec';
import {
  IssuerChange,
  PendingTransmissions,
  ProductionActivation,
  ProductionSefinCheck,
  SettingsRepository,
  StoredCertificate,
  StoredSettings,
} from './settings.repository';

type SettingsRow = typeof nfseSettings.$inferSelect;
type SettingsChanges = Partial<typeof nfseSettings.$inferInsert>;
type Executor =
  Database | Parameters<Parameters<Database['transaction']>[0]>[0];

const PRODUCTION = 'production';
const SUBMITTING = 'submitting';

const DEFAULT_ROW = { id: SETTINGS_ROW_ID } as const;

const RESTRICTED: SettingsChanges = {
  environment: 'restricted',
  productionEnabledAt: null,
  productionEnabledBy: null,
};

const CLEARED_PRODUCTION_CHECK: SettingsChanges = {
  productionSefinDigest: null,
  productionSefinCheckedAt: null,
};

const CLEARED_CERTIFICATE: SettingsChanges = {
  ...RESTRICTED,
  ...CLEARED_PRODUCTION_CHECK,
  certificateFile: null,
  certificatePasswordSealed: null,
  certificateDigest: null,
  certificateSubject: null,
  certificateIssuer: null,
  certificateValidFrom: null,
  certificateValidTo: null,
  certificateSavedAt: null,
  revocationState: null,
};

function storedCertificate(row: SettingsRow): StoredCertificate | null {
  const {
    certificateFile: file,
    certificatePasswordSealed: passwordSealed,
    certificateDigest: digest,
    certificateSubject: subject,
    certificateIssuer: issuer,
    certificateValidFrom: validFrom,
    certificateValidTo: validTo,
    certificateSavedAt: savedAt,
  } = row;
  if (
    !file ||
    !passwordSealed ||
    !digest ||
    !validFrom ||
    !validTo ||
    !savedAt
  ) {
    return null;
  }
  return {
    file,
    passwordSealed,
    digest,
    subject: subject ?? '',
    issuer: issuer ?? '',
    validFrom,
    validTo,
    savedAt,
  };
}

function toSettings(row: SettingsRow | undefined): StoredSettings {
  if (!row) {
    return {
      issuer: null,
      environment: 'restricted',
      productionEnabledAt: null,
      productionEnabledBy: null,
      productionSefinDigest: null,
      productionSefinCheckedAt: null,
      certificate: null,
      revocationState: null,
      lastManualBackupAt: null,
      dpsSeries: DEFAULT_DPS_SERIES,
      configurationRevision: null,
    };
  }

  const environment = NFSE_ENVIRONMENTS.find(
    (candidate) => candidate === row.environment,
  );
  if (!environment) {
    throw new DataIntegrityError(
      DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_ENVIRONMENT,
    );
  }

  return {
    issuer: decodeIssuerProfile(row.issuerProfile),
    environment,
    productionEnabledAt: row.productionEnabledAt,
    productionEnabledBy: row.productionEnabledBy,
    productionSefinDigest: row.productionSefinDigest,
    productionSefinCheckedAt: row.productionSefinCheckedAt,
    certificate: storedCertificate(row),
    revocationState: row.revocationState ?? null,
    lastManualBackupAt: row.lastManualBackupAt,
    dpsSeries: row.dpsSeries,
    configurationRevision: row.configurationRevision,
  };
}

@Injectable()
export class DrizzleSettingsRepository implements SettingsRepository {
  constructor(private readonly connection: DatabaseConnection) {}

  async read(): Promise<StoredSettings> {
    const rows = await this.connection.db.select().from(nfseSettings).limit(1);
    return toSettings(rows[0]);
  }

  saveIssuer(change: IssuerChange): Promise<StoredSettings> {
    return this.upsertRevised({
      issuerProfile: encodeIssuerProfile(change.issuer),
      ...(change.clearCertificate ? CLEARED_CERTIFICATE : {}),
    });
  }

  saveCertificate(certificate: StoredCertificate): Promise<StoredSettings> {
    return this.upsertRevised({
      certificateFile: certificate.file,
      certificatePasswordSealed: certificate.passwordSealed,
      certificateDigest: certificate.digest,
      certificateSubject: certificate.subject,
      certificateIssuer: certificate.issuer,
      certificateValidFrom: certificate.validFrom,
      certificateValidTo: certificate.validTo,
      certificateSavedAt: certificate.savedAt,
      revocationState: null,
      ...RESTRICTED,
      ...CLEARED_PRODUCTION_CHECK,
    });
  }

  clearCertificate(): Promise<StoredSettings> {
    return this.upsertRevised(CLEARED_CERTIFICATE);
  }

  saveProductionSefinCheck(
    check: ProductionSefinCheck,
  ): Promise<StoredSettings> {
    return this.upsert({
      productionSefinDigest: check.digest,
      productionSefinCheckedAt: check.checkedAt,
    });
  }

  enableProduction(activation: ProductionActivation): Promise<StoredSettings> {
    return this.upsertRevised({
      environment: 'production',
      productionEnabledAt: activation.enabledAt,
      productionEnabledBy: activation.enabledBy,
    });
  }

  useRestricted(): Promise<PendingTransmissions> {
    return this.connection.db.transaction(
      async (tx) => {
        await this.upsertRevised(RESTRICTED, tx);

        // A separate statement sees the claims that committed while the
        // update waited for their row lock.
        return this.productionTransmissions(tx);
      },
      { isolationLevel: 'read committed' },
    );
  }

  async recordManualBackup(at: Date): Promise<void> {
    await this.upsert({ lastManualBackupAt: at });
  }

  saveDpsSeries(series: string): Promise<StoredSettings> {
    return this.upsert({ dpsSeries: series });
  }

  async saveRevocationState(state: unknown): Promise<void> {
    await this.upsert({ revocationState: state as Record<string, unknown> });
  }

  async hasFiscalActivity(): Promise<boolean> {
    const result = await this.connection.db.execute<{ active: boolean }>(
      sql`SELECT EXISTS (SELECT 1 FROM ${nfseOperations}) OR EXISTS (SELECT 1 FROM ${nfseEvents}) AS active`,
    );
    return Boolean(result.rows[0]?.active);
  }

  private async productionTransmissions(
    executor: Executor,
  ): Promise<PendingTransmissions> {
    const [issuances] = await executor
      .select({ total: count() })
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.environment, PRODUCTION),
          eq(nfseOperations.state, SUBMITTING),
          gt(nfseOperations.leaseExpiresAt, sql`clock_timestamp()`),
        ),
      );
    const [events] = await executor
      .select({ total: count() })
      .from(nfseEvents)
      .innerJoin(nfseOperations, eq(nfseOperations.id, nfseEvents.operationId))
      .where(
        and(
          eq(nfseOperations.environment, PRODUCTION),
          eq(nfseEvents.state, SUBMITTING),
          gt(nfseEvents.leaseExpiresAt, sql`clock_timestamp()`),
        ),
      );
    return { issuances: issuances?.total ?? 0, events: events?.total ?? 0 };
  }

  private upsertRevised(
    changes: SettingsChanges,
    executor?: Executor,
  ): Promise<StoredSettings> {
    return this.upsert(
      { ...changes, configurationRevision: NEW_CONFIGURATION_REVISION },
      executor,
    );
  }

  private async upsert(
    changes: Omit<SettingsChanges, 'configurationRevision'> & {
      configurationRevision?: SQL;
    },
    executor: Executor = this.connection.db,
  ): Promise<StoredSettings> {
    const values = { ...changes, updatedAt: sql`clock_timestamp()` };
    const rows = await executor
      .insert(nfseSettings)
      .values({ ...DEFAULT_ROW, ...values })
      .onConflictDoUpdate({ target: nfseSettings.id, set: values })
      .returning();
    return toSettings(rows[0]);
  }
}
