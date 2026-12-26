import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { backupBeforeMigrations } from '../src/shared/db/backup/pre-migration-backup';
import { applyMigrations } from '../src/shared/db/migrations';

import type { ThrowawayDatabase } from './support/databases';
import { createThrowawayDatabase, withClient } from './support/databases';

const EXECUTABLE = 0o755;
const KEY_BYTES = 32;
const VERSIONS_PER_MAJOR = 10_000;

describe('Backup before migrations', () => {
  const originalPath = process.env.PATH;
  let database: ThrowawayDatabase;
  let serverVersion: number;
  let workDirectory: string;
  let backupDirectory: string;

  beforeEach(async () => {
    database = await createThrowawayDatabase();
    await applyMigrations(database.url);
    serverVersion = await withClient(database.url, async (client) => {
      const { rows } = await client.query<{ version: number }>(
        "SELECT current_setting('server_version_num')::int AS version",
      );
      return Math.floor(rows[0].version / VERSIONS_PER_MAJOR);
    });
    workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-pre-migration-'));
    backupDirectory = join(workDirectory, 'backups');
  });

  afterEach(async () => {
    process.env.PATH = originalPath;
    rmSync(workDirectory, { recursive: true, force: true });
    await database.drop();
  });

  // Prints its version for any argument, so a dump holds this same line.
  function installTools(dumpVersion: number, restoreVersion: number): void {
    const directory = join(workDirectory, 'bin');
    mkdirSync(directory);
    for (const [name, version] of [
      ['pg_dump', dumpVersion],
      ['pg_restore', restoreVersion],
    ] as const) {
      const tool = join(directory, name);
      writeFileSync(
        tool,
        `#!/bin/sh\necho "${name} (PostgreSQL) ${version}.0"\n`,
      );
      chmodSync(tool, EXECUTABLE);
    }
    process.env.PATH = `${directory}${delimiter}${originalPath}`;
  }

  async function leaveOneMigrationPending(): Promise<void> {
    await withClient(database.url, (client) =>
      client.query(
        'DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations)',
      ),
    );
  }

  function backUp() {
    return backupBeforeMigrations(database.url, {
      backupDirectory,
      encryptionKey: randomBytes(KEY_BYTES),
    });
  }

  it('creates the backup with the tools of the server version', async () => {
    installTools(serverVersion, serverVersion);
    await leaveOneMigrationPending();

    await expect(backUp()).resolves.toBe('created');
    expect(readdirSync(backupDirectory)).toHaveLength(1);
  });

  it.each([
    ['pg_dump', 1, 0],
    ['pg_restore', 0, 1],
  ])(
    'refuses a newer %s without writing a backup',
    async (_tool, dumpOffset, restoreOffset) => {
      installTools(serverVersion + dumpOffset, serverVersion + restoreOffset);
      await leaveOneMigrationPending();

      await expect(backUp()).rejects.toMatchObject({
        code: 'backup_tool_version_mismatch',
      });
      expect(existsSync(backupDirectory)).toBe(false);
    },
  );

  it('ignores the tools when no migration is pending', async () => {
    installTools(serverVersion + 1, serverVersion + 1);

    await expect(backUp()).resolves.toBe('not_needed');
  });
});
