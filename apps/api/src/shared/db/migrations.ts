import { resolve } from 'node:path';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import type {
  DatabaseMigrationState,
  MigrationOutcome,
} from './migration-state';
import {
  MIGRATION_OUTCOME,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  requiresBaseline,
} from './migration-state';

export const MIGRATIONS_FOLDER = resolve(__dirname, '../../../drizzle');

const APPLICATION_TABLE = 'public.nfse_operations';

export async function readMigrationState(
  pool: Pool,
): Promise<DatabaseMigrationState> {
  const tables = await pool.query<{
    application: string | null;
    journal: string | null;
  }>('SELECT to_regclass($1) AS application, to_regclass($2) AS journal', [
    APPLICATION_TABLE,
    `${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
  ]);
  const { application, journal } = tables.rows[0] ?? {};
  if (!journal) {
    return { hasApplicationTables: Boolean(application), appliedMigrations: 0 };
  }

  const applied = await pool.query<{ count: string }>(
    `SELECT count(*) AS count FROM "${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}"`,
  );
  return {
    hasApplicationTables: Boolean(application),
    appliedMigrations: Number(applied.rows[0]?.count ?? 0),
  };
}

export async function applyMigrations(
  databaseUrl: string,
  migrationsFolder: string = MIGRATIONS_FOLDER,
): Promise<MigrationOutcome> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });

  try {
    if (requiresBaseline(await readMigrationState(pool))) {
      return MIGRATION_OUTCOME.BASELINE_REQUIRED;
    }

    await migrate(drizzle(pool), {
      migrationsFolder,
      migrationsSchema: MIGRATIONS_SCHEMA,
      migrationsTable: MIGRATIONS_TABLE,
    });
    return MIGRATION_OUTCOME.APPLIED;
  } finally {
    await pool.end();
  }
}
