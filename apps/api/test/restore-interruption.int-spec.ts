import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { RestoreService } from '../src/modules/backup/application/restore.service';
import { BackupModule } from '../src/modules/backup/backup.module';
import { ManualBackupError } from '../src/modules/backup/domain/backup.types';
import type { DatabaseTools } from '../src/modules/backup/domain/ports/database-tools';
import { DATABASE_TOOLS } from '../src/modules/backup/domain/ports/database-tools';
import { PERMISSION } from '../src/shared/access/permissions';
import {
  ARCHIVE_FORMAT_VERSION,
  packArchive,
  sealArchive,
} from '../src/shared/backup/manual-archive';
import { RESTORE_MARKER_FILE } from '../src/shared/backup/restore-marker';
import { PgToolError } from '../src/shared/db/backup/pg-tools';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { applyMigrations } from '../src/shared/db/migrations';
import { PROCESS_RESTARTER } from '../src/shared/runtime/process-restarter';
import {
  generateLocalSecrets,
  LOCAL_SECRETS_FILE,
} from '../src/shared/secrets/local-secrets';
import type { SecretFileStore } from '../src/shared/secrets/secret-file.store';
import { SECRET_FILE_STORE } from '../src/shared/secrets/secret-file.store';
import type { RestoreRepository } from '../src/shared/settings/store/restore.repository';
import { RESTORE_REPOSITORY } from '../src/shared/settings/store/restore.repository';
import { RestoreGate } from '../src/shared/settings/store/restore-gate';

import type { ThrowawayDatabase } from './support/databases';
import { createThrowawayDatabase } from './support/databases';

const mockRestore = jest.fn();
const mockSafetyDump = jest.fn();

jest.mock('../src/shared/db/backup/pg-tools', () => ({
  ...jest.requireActual<object>('../src/shared/db/backup/pg-tools'),
  pgRestore: (...args: unknown[]): unknown => mockRestore(...args),
  pgDumpStream: (): unknown => mockSafetyDump(),
}));

const PASSWORD = 'synthetic-backup-password';
const identity: KeyIdentity = {
  id: '00000000-0000-4000-8000-000000000001',
  contributorIds: [],
  permissions: Object.values(PERMISSION),
};
const restarter = { schedule: jest.fn() };

let database: ThrowawayDatabase;
let workDirectory: string;
let testingModule: TestingModule;
let connection: DatabaseConnection;
let tools: DatabaseTools;

beforeEach(async () => {
  jest.clearAllMocks();
  mockSafetyDump.mockImplementation(() => ({
    stdout: Readable.from([Buffer.from('synthetic dump')]),
    done: Promise.resolve(),
  }));
  database = await createThrowawayDatabase();
  await applyMigrations(database.url);
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-restore-'));
  const secrets = generateLocalSecrets(randomBytes);
  mkdirSync(join(workDirectory, 'secrets'));
  writeFileSync(
    join(workDirectory, 'secrets', LOCAL_SECRETS_FILE),
    JSON.stringify(secrets),
  );
  testingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(
        loadAppConfig(
          {
            ME_NOTA_MODE: 'local',
            DATABASE_URL: database.url,
            ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
            ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
            ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
          },
          secrets,
        ),
      ),
      DatabaseModule,
      BackupModule,
    ],
  })
    .overrideProvider(PROCESS_RESTARTER)
    .useValue(restarter)
    .compile();
  connection = testingModule.get(DatabaseConnection);
  tools = testingModule.get<DatabaseTools>(DATABASE_TOOLS);
  jest.spyOn(tools, 'assertCompatible').mockResolvedValue(undefined);
});

afterEach(async () => {
  await testingModule?.close();
  await database?.drop();
  rmSync(workDirectory, { recursive: true, force: true });
});

async function restore() {
  const plain = packArchive(
    {
      formatVersion: ARCHIVE_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      appliedMigrations: 1,
    },
    [
      { name: 'database.dump', data: Buffer.from('synthetic dump') },
      {
        name: 'secrets.json',
        data: Buffer.from(JSON.stringify(generateLocalSecrets(randomBytes))),
      },
    ],
  );
  return testingModule
    .get(RestoreService)
    .restore(identity, await sealArchive(plain, PASSWORD), PASSWORD);
}

async function createOperation(): Promise<void> {
  await connection.db.execute(
    sql`INSERT INTO nfse_operations (contributor_id, api_key_id, client_idempotency_key, request_sha256, series, dps_number, dps_id, layout, environment, state, attempt_number, reconciliation_count)
        VALUES (gen_random_uuid(), gen_random_uuid(), 'late', 'hash', '1', '1', 'DPS-late', 'layout', 'restricted', 'allocated', 0, 0)`,
  );
}

async function operationCount(): Promise<number> {
  const result = await connection.db.execute(
    sql`SELECT id FROM nfse_operations`,
  );
  return result.rows.length;
}

function markerExists(): boolean {
  return existsSync(join(workDirectory, 'secrets', RESTORE_MARKER_FILE));
}

function gateIsOpen(): boolean {
  try {
    testingModule.get(RestoreGate).assertOpen();
    return true;
  } catch {
    return false;
  }
}

describe('Interrupted restore', () => {
  it('stops at the first check when the installation has an operation', async () => {
    await createOperation();

    await expect(restore()).rejects.toMatchObject({
      code: 'installation_not_empty',
    });

    expect(mockSafetyDump).not.toHaveBeenCalled();
    expect(gateIsOpen()).toBe(true);
  });

  it('changes nothing when an operation appears after the first check', async () => {
    const restores = testingModule.get<RestoreRepository>(RESTORE_REPOSITORY);
    const reset = restores.resetDatabase.bind(restores);
    jest.spyOn(restores, 'resetDatabase').mockImplementationOnce(async (o) => {
      await createOperation();
      return reset(o);
    });

    await expect(restore()).rejects.toMatchObject({
      code: 'installation_not_empty',
    });

    expect(await operationCount()).toBe(1);
    expect(mockRestore).not.toHaveBeenCalled();
    expect(restarter.schedule).not.toHaveBeenCalled();
    expect(markerExists()).toBe(false);
    expect(gateIsOpen()).toBe(true);
  });

  it('keeps the block when the marker cannot be removed', async () => {
    const restores = testingModule.get<RestoreRepository>(RESTORE_REPOSITORY);
    const reset = restores.resetDatabase.bind(restores);
    jest.spyOn(restores, 'resetDatabase').mockImplementationOnce(async (o) => {
      await createOperation();
      return reset(o);
    });
    jest
      .spyOn(testingModule.get<SecretFileStore>(SECRET_FILE_STORE), 'remove')
      .mockRejectedValue(
        Object.assign(new Error('Permission denied'), { code: 'EACCES' }),
      );

    await expect(restore()).rejects.toMatchObject({ code: 'restore_failed' });

    expect(await operationCount()).toBe(1);
    expect(markerExists()).toBe(true);
    expect(gateIsOpen()).toBe(false);
    expect(restarter.schedule).toHaveBeenCalledTimes(1);
  });

  it('changes nothing with tools of another version', async () => {
    jest
      .spyOn(tools, 'assertCompatible')
      .mockRejectedValue(new ManualBackupError('backup_database_tool_version'));

    await expect(restore()).rejects.toMatchObject({
      code: 'backup_database_tool_version',
    });

    expect(mockSafetyDump).not.toHaveBeenCalled();
    expect(markerExists()).toBe(false);
    expect(gateIsOpen()).toBe(true);
  });

  it('releases transmissions when the safety copy fails', async () => {
    mockSafetyDump.mockImplementation(() => ({
      stdout: Readable.from([]),
      done: Promise.reject(new PgToolError('postgres_tool_interrupted')),
    }));

    await expect(restore()).rejects.toMatchObject({
      code: 'restore_safety_backup_failed',
    });

    expect(await operationCount()).toBe(0);
    expect(markerExists()).toBe(false);
    expect(gateIsOpen()).toBe(true);
  });

  it('keeps the marker and the block when the import is interrupted', async () => {
    mockRestore.mockRejectedValue(new PgToolError('postgres_tool_interrupted'));

    await expect(restore()).rejects.toMatchObject({ code: 'restore_failed' });

    expect(markerExists()).toBe(true);
    expect(gateIsOpen()).toBe(false);
    expect(restarter.schedule).toHaveBeenCalledTimes(1);
  });
  it('keeps the marker and the block when the migrations fail', async () => {
    mockRestore.mockResolvedValue(undefined);
    jest
      .spyOn(tools, 'migrate')
      .mockRejectedValue(new Error('Synthetic migration failure'));

    await expect(restore()).rejects.toMatchObject({ code: 'restore_failed' });

    expect(markerExists()).toBe(true);
    expect(gateIsOpen()).toBe(false);
    expect(restarter.schedule).toHaveBeenCalledTimes(1);
  });
});
