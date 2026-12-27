import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BASELINE_RESULT, baselineDatabase } from '../src/shared/db/baseline';
import { CATALOG_ITEM } from '../src/shared/db/catalog/schema-catalog';
import { MIGRATION_OUTCOME } from '../src/shared/db/migration-state';
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
} from '../src/shared/db/migrations';

import type { ThrowawayDatabase } from './support/databases';
import { createThrowawayDatabase, withClient } from './support/databases';

const PUSHED_CNPJ = '11222333000181';
const TEMPORARY_DATABASE_PATTERN = 'menota_baseline_%';

function journalEntryCount(): number {
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: unknown[] };
  return journal.entries.length;
}

async function simulatePushedDatabase(url: string): Promise<void> {
  await applyMigrations(url);
  await withClient(url, async (client) => {
    await client.query('DROP SCHEMA drizzle CASCADE');
    await client.query(
      'INSERT INTO nfse_contributors (document, document_type) VALUES ($1, $2)',
      [PUSHED_CNPJ, 'cnpj'],
    );
  });
}

async function migrationHistoryCount(url: string): Promise<number | null> {
  return withClient(url, async (client) => {
    const table = await client.query<{ journal: string | null }>(
      "SELECT to_regclass('drizzle.__drizzle_migrations') AS journal",
    );
    if (!table.rows[0]?.journal) return null;
    const rows = await client.query<{ count: string }>(
      'SELECT count(*) AS count FROM drizzle.__drizzle_migrations',
    );
    return Number(rows.rows[0]?.count);
  });
}

describe('db:baseline', () => {
  let database: ThrowawayDatabase;

  beforeEach(async () => {
    database = await createThrowawayDatabase();
  });

  afterEach(async () => {
    await database.drop();
  });

  it('registers the migrations of a matching database and keeps its data', async () => {
    await simulatePushedDatabase(database.url);

    const result = await baselineDatabase(database.url);

    expect(result).toEqual({
      status: BASELINE_RESULT.MARKED,
      migrations: journalEntryCount(),
    });
    await expect(applyMigrations(database.url)).resolves.toBe(
      MIGRATION_OUTCOME.APPLIED,
    );
    const documents = await withClient(database.url, async (client) => {
      const rows = await client.query<{ document: string }>(
        'SELECT document FROM nfse_contributors',
      );
      return rows.rows.map((row) => row.document);
    });
    expect(documents).toEqual([PUSHED_CNPJ]);
  });

  it('lists differences and changes nothing when the schema diverges', async () => {
    await simulatePushedDatabase(database.url);
    await withClient(database.url, (client) =>
      client.query(
        'ALTER TABLE nfse_contributors ALTER COLUMN document_type DROP DEFAULT',
      ),
    );

    const result = await baselineDatabase(database.url);

    expect(result).toEqual({
      status: BASELINE_RESULT.DIVERGED,
      differences: [
        expect.objectContaining({
          item: CATALOG_ITEM.COLUMN,
          table: 'nfse_contributors',
          name: 'document_type',
        }),
      ],
    });
    await expect(migrationHistoryCount(database.url)).resolves.toBeNull();
  });

  it('does nothing on a database that already has migration history', async () => {
    await applyMigrations(database.url);

    await expect(baselineDatabase(database.url)).resolves.toEqual({
      status: BASELINE_RESULT.ALREADY_VERSIONED,
    });
  });

  it('does nothing on an empty database', async () => {
    await expect(baselineDatabase(database.url)).resolves.toEqual({
      status: BASELINE_RESULT.EMPTY_DATABASE,
    });
    await expect(migrationHistoryCount(database.url)).resolves.toBeNull();
  });

  it('drops the temporary reference database', async () => {
    await simulatePushedDatabase(database.url);

    await baselineDatabase(database.url);

    const leftovers = await withClient(database.url, async (client) => {
      const rows = await client.query(
        'SELECT datname FROM pg_database WHERE datname LIKE $1',
        [TEMPORARY_DATABASE_PATTERN],
      );
      return rows.rowCount;
    });
    expect(leftovers).toBe(0);
  });
});
