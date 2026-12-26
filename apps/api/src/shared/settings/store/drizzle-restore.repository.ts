import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, getTableName, inArray, sql } from 'drizzle-orm';

import { API_KEY_KIND } from '@shared/access/permissions';
import { Database, DatabaseConnection } from '@shared/db/database.module';
import {
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
} from '@shared/db/migration-state';
import {
  nfseApiKeys,
  nfseEnvironmentCounters,
  nfseEvents,
  nfseOperations,
  nfseRestores,
  nfseServiceTemplates,
  nfseSettings,
  nfseSharedCounters,
} from '@shared/db/schema';
import {
  APPLICATION_SCHEMA,
  foreignRelations,
  OWNED_RELATIONS,
} from '@shared/db/schema-tables';
import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';
import { hasErrorCode } from '@shared/errors/error-code';

import { NEW_CONFIGURATION_REVISION } from './configuration-revision';
import {
  InstallationUsage,
  isInstallationUsed,
  NormalizedCounts,
  NUMBERING_DECISION,
  NumberingDecision,
  NumberingDecisionRecord,
  RESET_OUTCOME,
  ResetOptions,
  ResetOutcome,
  RestoreRecord,
  RestoreRepository,
} from './restore.repository';

const UNCERTAIN = 'uncertain';
const DEPENDENT_OBJECTS_STILL_EXIST = '2BP01';
const LOCK_NOT_AVAILABLE = '55P03';
const RESET_LOCK_WAIT_MS = 15_000;
const RESTRICTED = 'restricted';
const UNFINISHED_OPERATION_STATES = ['allocated', 'signed', 'submitting'];
const UNFINISHED_EVENT_STATES = ['pending', 'signed', 'submitting'];
const BLOCKING_STATES = ['uncertain', 'needs_attention'];
const DECISIONS: readonly NumberingDecision[] =
  Object.values(NUMBERING_DECISION);

type RestoreRow = typeof nfseRestores.$inferSelect;

function toDecision(value: string | null): NumberingDecision | null {
  if (value === null) return null;
  const decision = DECISIONS.find((candidate) => candidate === value);
  if (!decision) {
    throw new DataIntegrityError(DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_STATE);
  }
  return decision;
}

function toRecord(row: RestoreRow): RestoreRecord {
  return {
    id: row.id,
    restoredAt: row.restoredAt,
    backupCreatedAt: row.backupCreatedAt,
    numberingDecision: toDecision(row.numberingDecision),
    decidedSeries: row.decidedSeries,
    decidedAt: row.decidedAt,
  };
}

function failedWith(error: unknown, code: string): boolean {
  if (hasErrorCode(error) && error.code === code) return true;
  return (
    error instanceof Error &&
    error.cause !== undefined &&
    failedWith(error.cause, code)
  );
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quotedRelation(qualified: string): string {
  const [schemaName, table] = qualified.split('.');
  return `${quoted(schemaName)}.${quoted(table)}`;
}

async function usageOf(
  executor: Pick<Database, 'execute' | 'select'>,
): Promise<InstallationUsage> {
  const activity = await executor.execute<{ active: boolean }>(
    sql`SELECT EXISTS (SELECT 1 FROM ${nfseOperations}) OR EXISTS (SELECT 1 FROM ${nfseEvents}) AS active`,
  );
  const [settings] = await executor
    .select({
      issuer: nfseSettings.issuerProfile,
      certificate: nfseSettings.certificateFile,
    })
    .from(nfseSettings)
    .limit(1);
  const [templates] = await executor
    .select({ total: count() })
    .from(nfseServiceTemplates);
  const [keys] = await executor
    .select({ total: count() })
    .from(nfseApiKeys)
    .where(eq(nfseApiKeys.kind, API_KEY_KIND.INTEGRATION));
  return {
    fiscalActivity: Boolean(activity.rows[0]?.active),
    issuerConfigured: Boolean(settings?.issuer),
    certificateSaved: Boolean(settings?.certificate),
    serviceTemplates: templates?.total ?? 0,
    integrationKeys: keys?.total ?? 0,
  };
}

@Injectable()
export class DrizzleRestoreRepository implements RestoreRepository {
  constructor(private readonly connection: DatabaseConnection) {}

  async latest(): Promise<RestoreRecord | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseRestores)
      .orderBy(desc(nfseRestores.restoredAt))
      .limit(1);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async record(backupCreatedAt: Date): Promise<void> {
    await this.connection.db.insert(nfseRestores).values({ backupCreatedAt });
  }

  async recordDecision(decision: NumberingDecisionRecord): Promise<void> {
    await this.connection.db
      .update(nfseRestores)
      .set({
        numberingDecision: decision.decision,
        decidedSeries: decision.series,
        decidedAt: decision.decidedAt,
        decidedBy: decision.decidedBy,
      })
      .where(eq(nfseRestores.id, decision.restoreId));
  }

  async appliedMigrations(): Promise<number> {
    const history = `${quoted(MIGRATIONS_SCHEMA)}.${quoted(MIGRATIONS_TABLE)}`;
    const applied = await this.connection.db.execute<{ total: number }>(
      sql.raw(`SELECT count(*)::int AS total FROM ${history}`),
    );
    return applied.rows[0]?.total ?? 0;
  }

  async foreignRelations(): Promise<string[]> {
    return foreignRelations(await this.candidateRelations());
  }

  installationUsage(): Promise<InstallationUsage> {
    return usageOf(this.connection.db);
  }

  async resetDatabase(options: ResetOptions): Promise<ResetOutcome> {
    const existing = new Set(await this.candidateRelations());
    const owned = [...OWNED_RELATIONS]
      .filter((name) => existing.has(name))
      .map(quotedRelation);
    try {
      return await this.connection.db.transaction(async (transaction) => {
        await transaction.execute(
          sql.raw(`SET LOCAL lock_timeout = '${RESET_LOCK_WAIT_MS}ms'`),
        );
        if (owned.length > 0) {
          await transaction.execute(
            sql.raw(`LOCK TABLE ${owned.join(', ')} IN ACCESS EXCLUSIVE MODE`),
          );
        }
        // Nothing can be written from here on, so this answer is final.
        if (
          options.requireEmpty &&
          isInstallationUsed(await usageOf(transaction))
        ) {
          return RESET_OUTCOME.IN_USE;
        }

        for (const relation of owned) {
          await transaction.execute(sql.raw(`DROP TABLE ${relation}`));
        }
        const leftovers = await transaction.execute<{ total: number }>(
          sql`SELECT count(*)::int AS total FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${MIGRATIONS_SCHEMA}`,
        );
        if ((leftovers.rows[0]?.total ?? 0) === 0) {
          await transaction.execute(
            sql.raw(`DROP SCHEMA IF EXISTS ${quoted(MIGRATIONS_SCHEMA)}`),
          );
        }
        return RESET_OUTCOME.RESET;
      });
    } catch (error) {
      if (failedWith(error, DEPENDENT_OBJECTS_STILL_EXIST)) {
        return RESET_OUTCOME.BLOCKED_BY_DEPENDENTS;
      }
      if (failedWith(error, LOCK_NOT_AVAILABLE)) return RESET_OUTCOME.BUSY;
      throw error;
    }
  }

  async normalizeUnfinished(): Promise<NormalizedCounts> {
    const operations = await this.connection.db
      .update(nfseOperations)
      .set({
        state: UNCERTAIN,
        leaseOwner: null,
        leaseExpiresAt: null,
        nextReconciliationAt: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(inArray(nfseOperations.state, UNFINISHED_OPERATION_STATES))
      .returning({ id: nfseOperations.id });
    const events = await this.connection.db
      .update(nfseEvents)
      .set({
        state: UNCERTAIN,
        leaseOwner: null,
        leaseExpiresAt: null,
        nextReconciliationAt: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(inArray(nfseEvents.state, UNFINISHED_EVENT_STATES))
      .returning({ id: nfseEvents.id });
    return { operations: operations.length, events: events.length };
  }

  async resetSettingsAfterRestore(): Promise<void> {
    await this.connection.db.update(nfseSettings).set({
      environment: RESTRICTED,
      productionEnabledAt: null,
      productionEnabledBy: null,
      productionSefinDigest: null,
      productionSefinCheckedAt: null,
      revocationState: null,
      updatedAt: sql`clock_timestamp()`,
    });
    await this.renewConfigurationRevision();
  }

  // A recovered installation may predate the column; its migration then
  // creates a new value.
  async renewConfigurationRevision(): Promise<void> {
    const found = await this.connection.db.execute<{ present: boolean }>(
      sql`SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = ${APPLICATION_SCHEMA}
              AND table_name = ${getTableName(nfseSettings)}
              AND column_name = ${nfseSettings.configurationRevision.name}
          ) AS present`,
    );
    if (!found.rows[0]?.present) return;

    await this.connection.db
      .update(nfseSettings)
      .set({ configurationRevision: NEW_CONFIGURATION_REVISION });
  }

  async seriesUsed(series: string): Promise<boolean> {
    const [operations, counters, shared] = await Promise.all([
      this.connection.db
        .select({ total: count() })
        .from(nfseOperations)
        .where(eq(nfseOperations.series, series)),
      this.connection.db
        .select({ total: count() })
        .from(nfseEnvironmentCounters)
        .where(eq(nfseEnvironmentCounters.series, series)),
      this.connection.db
        .select({ total: count() })
        .from(nfseSharedCounters)
        .where(eq(nfseSharedCounters.series, series)),
    ]);
    return [operations, counters, shared].some(
      (rows) => (rows[0]?.total ?? 0) > 0,
    );
  }

  async blockingInSeries(series: string): Promise<number> {
    const rows = await this.connection.db
      .select({ total: count() })
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.series, series),
          inArray(nfseOperations.state, BLOCKING_STATES),
        ),
      );
    return rows[0]?.total ?? 0;
  }

  private async candidateRelations(): Promise<string[]> {
    const relations = await this.connection.db.execute<{ name: string }>(
      sql`SELECT n.nspname || '.' || c.relname AS name
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
            AND n.nspname IN (${APPLICATION_SCHEMA}, ${MIGRATIONS_SCHEMA})`,
    );
    return relations.rows.map((row) => row.name);
  }
}
