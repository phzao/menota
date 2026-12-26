import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import {
  backupFileName,
  backupsToPrune,
  hasEnoughSpace,
  needsBackupBeforeMigrations,
} from './backup-policy';
import { readEncryptedFile, writeEncryptedFile } from './encrypted-file';

describe('backup policy', () => {
  it('backs up only a migrated database that has pending migrations', () => {
    const migrated = { hasApplicationTables: true, appliedMigrations: 3 };

    expect(
      needsBackupBeforeMigrations({ ...migrated, knownMigrations: 4 }),
    ).toBe(true);
    expect(
      needsBackupBeforeMigrations({ ...migrated, knownMigrations: 3 }),
    ).toBe(false);
    expect(
      needsBackupBeforeMigrations({
        hasApplicationTables: false,
        appliedMigrations: 0,
        knownMigrations: 3,
      }),
    ).toBe(false);
  });

  it('requires twice the database size free', () => {
    expect(hasEnoughSpace(200, 100)).toBe(true);
    expect(hasEnoughSpace(199, 100)).toBe(false);
  });

  it('keeps the three newest backups', () => {
    const names = [
      '2026-01-01T00:00:00.000Z',
      '2026-02-01T00:00:00.000Z',
      '2026-03-01T00:00:00.000Z',
      '2026-04-01T00:00:00.000Z',
    ].map((iso) => backupFileName(new Date(iso)));

    expect(backupsToPrune([...names, 'notes.txt'])).toEqual([names[0]]);
  });
});

describe('encrypted backup file', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'me-nota-backup-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips the dump and is readable only by its owner', async () => {
    const key = randomBytes(32);
    const path = join(directory, 'backup.dump.enc');
    const dump = randomBytes(100_000);

    await writeEncryptedFile(
      Readable.from([dump.subarray(0, 50_000), dump.subarray(50_000)]),
      path,
      key,
    );

    expect(await readEncryptedFile(path, key)).toEqual(dump);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    await expect(
      readEncryptedFile(path, randomBytes(32)),
    ).rejects.toMatchObject({
      code: 'secret_box_cannot_open',
    });
  });
});
