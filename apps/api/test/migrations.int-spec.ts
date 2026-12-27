import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MIGRATION_OUTCOME } from '../src/shared/db/migration-state';
import {
  applyMigrations,
  MIGRATIONS_FOLDER,
} from '../src/shared/db/migrations';

import type { ThrowawayDatabase } from './support/databases';
import { createThrowawayDatabase, withClient } from './support/databases';

const JOURNAL_PATH = ['meta', '_journal.json'];
const FIRST_MIGRATION_COUNT = 1;
const LEGACY_CNPJ = '11222333000181';

interface Journal {
  entries: unknown[];
}

function truncatedMigrations(directory: string, count: number): string {
  cpSync(MIGRATIONS_FOLDER, directory, { recursive: true });
  const journalFile = join(directory, ...JOURNAL_PATH);
  const journal = JSON.parse(readFileSync(journalFile, 'utf8')) as Journal;
  writeFileSync(
    journalFile,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }),
  );
  return directory;
}

describe('Versioned migrations', () => {
  let database: ThrowawayDatabase;
  let workDirectory: string;

  beforeEach(async () => {
    database = await createThrowawayDatabase();
    workDirectory = mkdtempSync(join(tmpdir(), 'menota-migrations-'));
  });

  afterEach(async () => {
    rmSync(workDirectory, { recursive: true, force: true });
    await database.drop();
  });

  it('upgrades a database with contributors created before the document type', async () => {
    const firstOnly = truncatedMigrations(workDirectory, FIRST_MIGRATION_COUNT);
    await expect(applyMigrations(database.url, firstOnly)).resolves.toBe(
      MIGRATION_OUTCOME.APPLIED,
    );
    await withClient(database.url, (client) =>
      client.query('INSERT INTO nfse_contributors (cnpj) VALUES ($1)', [
        LEGACY_CNPJ,
      ]),
    );

    await expect(applyMigrations(database.url)).resolves.toBe(
      MIGRATION_OUTCOME.APPLIED,
    );

    const rows = await withClient(database.url, async (client) => {
      const result = await client.query<{
        document: string;
        document_type: string;
      }>('SELECT document, document_type FROM nfse_contributors');
      return result.rows;
    });
    expect(rows).toEqual([{ document: LEGACY_CNPJ, document_type: 'cnpj' }]);
  });

  it('is idempotent on an up-to-date database', async () => {
    await applyMigrations(database.url);

    await expect(applyMigrations(database.url)).resolves.toBe(
      MIGRATION_OUTCOME.APPLIED,
    );
  });

  it('leaves a database created with db:push untouched', async () => {
    await applyMigrations(database.url);
    await withClient(database.url, (client) =>
      client.query('DROP SCHEMA drizzle CASCADE'),
    );

    await expect(applyMigrations(database.url)).resolves.toBe(
      MIGRATION_OUTCOME.BASELINE_REQUIRED,
    );

    const history = await withClient(database.url, async (client) => {
      const result = await client.query<{ journal: string | null }>(
        "SELECT to_regclass('drizzle.__drizzle_migrations') AS journal",
      );
      return result.rows[0]?.journal;
    });
    expect(history).toBeNull();
  });
});
