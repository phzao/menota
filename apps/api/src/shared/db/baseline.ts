import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';

import { readSchemaCatalog } from './catalog/catalog-reader';
import type { CatalogDifference } from './catalog/schema-catalog';
import { compareCatalogs } from './catalog/schema-catalog';
import {
  BASELINE_STATUS,
  baselineStep,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
} from './migration-state';
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
  readMigrationState,
} from './migrations';

export const BASELINE_RESULT = {
  ALREADY_VERSIONED: BASELINE_STATUS.ALREADY_VERSIONED,
  EMPTY_DATABASE: BASELINE_STATUS.EMPTY_DATABASE,
  DIVERGED: 'diverged',
  MARKED: 'marked',
} as const;

export type BaselineResult =
  | { status: typeof BASELINE_RESULT.ALREADY_VERSIONED }
  | { status: typeof BASELINE_RESULT.EMPTY_DATABASE }
  | {
      status: typeof BASELINE_RESULT.DIVERGED;
      differences: readonly CatalogDifference[];
    }
  | { status: typeof BASELINE_RESULT.MARKED; migrations: number };

interface MigrationRecord {
  hash: string;
  created_at: string;
}

const TEMPORARY_DATABASE_PREFIX = 'menota_baseline_';
const SINGLE_CONNECTION = 1;
const HISTORY_TABLE = `"${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}"`;
const CREATE_HISTORY_TABLE_SQL = `CREATE TABLE IF NOT EXISTS ${HISTORY_TABLE} (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
)`;

export function databaseUrlWithName(url: string, databaseName: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${databaseName}`;
  return parsed.toString();
}

function temporaryDatabaseName(): string {
  return `${TEMPORARY_DATABASE_PREFIX}${randomUUID().replaceAll('-', '')}`;
}

function singleConnectionPool(url: string): Pool {
  return new Pool({ connectionString: url, max: SINGLE_CONNECTION });
}

async function withTemporaryDatabase<T>(
  server: Pool,
  serverUrl: string,
  run: (databaseUrl: string) => Promise<T>,
): Promise<T> {
  const name = temporaryDatabaseName();
  await server.query(`CREATE DATABASE "${name}"`);
  try {
    return await run(databaseUrlWithName(serverUrl, name));
  } finally {
    await server.query(`DROP DATABASE IF EXISTS "${name}"`);
  }
}

async function readMigrationHistory(pool: Pool): Promise<MigrationRecord[]> {
  const result = await pool.query<MigrationRecord>(
    `SELECT hash, created_at FROM ${HISTORY_TABLE} ORDER BY id`,
  );
  return result.rows;
}

async function markMigrations(
  pool: Pool,
  history: readonly MigrationRecord[],
): Promise<BaselineResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${MIGRATIONS_SCHEMA}"`);
    await client.query(CREATE_HISTORY_TABLE_SQL);
    await client.query(`LOCK TABLE ${HISTORY_TABLE} IN EXCLUSIVE MODE`);
    const existing = await client.query<{ count: string }>(
      `SELECT count(*) AS count FROM ${HISTORY_TABLE}`,
    );
    if (Number(existing.rows[0]?.count ?? 0) > 0) {
      await client.query('ROLLBACK');
      return { status: BASELINE_RESULT.ALREADY_VERSIONED };
    }

    for (const record of history) {
      await client.query(
        `INSERT INTO ${HISTORY_TABLE} (hash, created_at) VALUES ($1, $2)`,
        [record.hash, record.created_at],
      );
    }
    await client.query('COMMIT');
    return { status: BASELINE_RESULT.MARKED, migrations: history.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function compareWithMigrations(
  target: Pool,
  referenceUrl: string,
  migrationsFolder: string,
): Promise<BaselineResult> {
  await applyMigrations(referenceUrl, migrationsFolder);
  const reference = singleConnectionPool(referenceUrl);
  try {
    const differences = compareCatalogs(
      await readSchemaCatalog(reference),
      await readSchemaCatalog(target),
    );
    if (differences.length > 0) {
      return { status: BASELINE_RESULT.DIVERGED, differences };
    }
    return await markMigrations(target, await readMigrationHistory(reference));
  } finally {
    await reference.end();
  }
}

export async function baselineDatabase(
  databaseUrl: string,
  migrationsFolder: string = MIGRATIONS_FOLDER,
): Promise<BaselineResult> {
  const target = singleConnectionPool(databaseUrl);
  try {
    const step = baselineStep(await readMigrationState(target));
    if (step !== BASELINE_STATUS.COMPARE) return { status: step };

    return await withTemporaryDatabase(target, databaseUrl, (referenceUrl) =>
      compareWithMigrations(target, referenceUrl, migrationsFolder),
    );
  } finally {
    await target.end();
  }
}
