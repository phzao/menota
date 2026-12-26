import { mkdir, readdir, rename, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';

import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import type { LocalStorageSettings } from '@config/app-config';

import { DomainError } from '@shared/errors/domain-error';

import { MIGRATIONS_FOLDER, readMigrationState } from '../migrations';

import {
  BACKUP_POLICY,
  backupFileName,
  backupsToPrune,
  hasEnoughSpace,
  needsBackupBeforeMigrations,
} from './backup-policy';
import { writeEncryptedFile } from './encrypted-file';
import type { ToolLimits } from './pg-tools';
import { PG_TOOL_FAILURE, pgDumpStream, PgToolError } from './pg-tools';
import { assertToolsMatchServer } from './tool-version';

export const BACKUP_ERROR = {
  NOT_ENOUGH_SPACE: 'backup_not_enough_space',
  DUMP_FAILED: 'backup_dump_failed',
  DUMP_UNAVAILABLE: 'backup_dump_unavailable',
  TOOL_VERSION: 'backup_tool_version_mismatch',
} as const;

export type BackupErrorCode = (typeof BACKUP_ERROR)[keyof typeof BACKUP_ERROR];

export class BackupError extends DomainError<BackupErrorCode> {
  constructor(code: BackupErrorCode) {
    super(code);
  }
}

export const BACKUP_OUTCOME = {
  NOT_NEEDED: 'not_needed',
  CREATED: 'created',
} as const;

export type BackupOutcome =
  (typeof BACKUP_OUTCOME)[keyof typeof BACKUP_OUTCOME];

const DIRECTORY_MODE = 0o700;
const TEMPORARY_SUFFIX = '.partial';

async function pendingState(pool: Pool, migrationsFolder: string) {
  const state = await readMigrationState(pool);
  return {
    ...state,
    knownMigrations: readMigrationFiles({ migrationsFolder }).length,
  };
}

async function databaseBytes(pool: Pool): Promise<number> {
  const result = await pool.query<{ size: string }>(
    'SELECT pg_database_size(current_database()) AS size',
  );
  return Number(result.rows[0]?.size ?? 0);
}

async function freeBytes(directory: string): Promise<number> {
  const info = await statfs(directory);
  return info.bavail * info.bsize;
}

function backupErrorCode(error: PgToolError): BackupErrorCode {
  switch (error.code) {
    case PG_TOOL_FAILURE.UNAVAILABLE:
      return BACKUP_ERROR.DUMP_UNAVAILABLE;
    case PG_TOOL_FAILURE.VERSION_MISMATCH:
      return BACKUP_ERROR.TOOL_VERSION;
    default:
      return BACKUP_ERROR.DUMP_FAILED;
  }
}

async function assertUsableTools(pool: Pool): Promise<void> {
  try {
    await assertToolsMatchServer(drizzle(pool));
  } catch (error) {
    if (!(error instanceof PgToolError)) throw error;
    throw new BackupError(backupErrorCode(error));
  }
}

async function dumpTo(
  databaseUrl: string,
  path: string,
  key: Buffer,
  limits?: ToolLimits,
): Promise<void> {
  const { stdout, done } = pgDumpStream(databaseUrl, limits);
  try {
    await Promise.all([writeEncryptedFile(stdout, path, key), done]);
  } catch (error) {
    if (!(error instanceof PgToolError)) throw error;
    throw new BackupError(backupErrorCode(error));
  }
}

async function prune(directory: string): Promise<void> {
  for (const name of backupsToPrune(await readdir(directory))) {
    await rm(join(directory, name), { force: true });
  }
}

export async function backupBeforeMigrations(
  databaseUrl: string,
  storage: Pick<LocalStorageSettings, 'backupDirectory' | 'encryptionKey'>,
  migrationsFolder: string = MIGRATIONS_FOLDER,
): Promise<BackupOutcome> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  let size: number;
  try {
    const state = await pendingState(pool, migrationsFolder);
    if (!needsBackupBeforeMigrations(state)) return BACKUP_OUTCOME.NOT_NEEDED;
    await assertUsableTools(pool);
    size = await databaseBytes(pool);
  } finally {
    await pool.end();
  }

  const directory = storage.backupDirectory;
  await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
  if (!hasEnoughSpace(await freeBytes(directory), size)) {
    throw new BackupError(BACKUP_ERROR.NOT_ENOUGH_SPACE);
  }

  const finalPath = join(directory, backupFileName(new Date()));
  const partialPath = `${finalPath}${TEMPORARY_SUFFIX}`;
  try {
    await dumpTo(databaseUrl, partialPath, storage.encryptionKey);
    await rename(partialPath, finalPath);
  } catch (error) {
    await rm(partialPath, { force: true });
    throw error;
  }

  await prune(directory);
  return BACKUP_OUTCOME.CREATED;
}

export async function backupBeforeRestore(
  databaseUrl: string,
  storage: Pick<LocalStorageSettings, 'backupDirectory' | 'encryptionKey'>,
  limits?: ToolLimits,
): Promise<string> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  let size: number;
  try {
    size = await databaseBytes(pool);
  } finally {
    await pool.end();
  }

  const directory = storage.backupDirectory;
  await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
  if (!hasEnoughSpace(await freeBytes(directory), size)) {
    throw new BackupError(BACKUP_ERROR.NOT_ENOUGH_SPACE);
  }

  const finalPath = join(
    directory,
    backupFileName(new Date(), BACKUP_POLICY.RESTORE_FILE_PREFIX),
  );
  const partialPath = `${finalPath}${TEMPORARY_SUFFIX}`;
  try {
    await dumpTo(databaseUrl, partialPath, storage.encryptionKey, limits);
    await rename(partialPath, finalPath);
  } catch (error) {
    await rm(partialPath, { force: true });
    throw error;
  }
  return finalPath;
}
