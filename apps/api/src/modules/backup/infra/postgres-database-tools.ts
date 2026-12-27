import { basename } from 'node:path';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { readMigrationFiles } from 'drizzle-orm/migrator';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import {
  PG_TOOL_FAILURE,
  pgDump,
  pgRestore,
  PgToolError,
} from '@shared/db/backup/pg-tools';
import {
  backupBeforeRestore,
  BackupError,
} from '@shared/db/backup/pre-migration-backup';
import { TOOL_TIME_LIMIT_MS } from '@shared/db/backup/tool-time-limits';
import { assertToolsMatchServer } from '@shared/db/backup/tool-version';
import { DatabaseConnection } from '@shared/db/database.module';
import { MIGRATION_OUTCOME } from '@shared/db/migration-state';
import { applyMigrations, MIGRATIONS_FOLDER } from '@shared/db/migrations';

import {
  MANUAL_BACKUP_ERROR,
  ManualBackupError,
  ManualBackupErrorCode,
} from '../domain/backup.types';
import { DatabaseTools } from '../domain/ports/database-tools';

@Injectable()
export class PostgresDatabaseTools implements DatabaseTools {
  private readonly logger = new Logger(PostgresDatabaseTools.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly connection: DatabaseConnection,
  ) {}

  knownMigrations(): number {
    return readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER }).length;
  }

  async assertCompatible(): Promise<void> {
    try {
      await assertToolsMatchServer(this.connection.db);
    } catch (error) {
      if (!(error instanceof PgToolError)) throw error;
      this.logger.error(`Database tools refused: ${error.code}`);
      throw new ManualBackupError(
        error.code === PG_TOOL_FAILURE.VERSION_MISMATCH
          ? MANUAL_BACKUP_ERROR.DATABASE_TOOL_VERSION
          : MANUAL_BACKUP_ERROR.DATABASE_TOOL_FAILED,
      );
    }
  }

  dump(signal: AbortSignal): Promise<Buffer> {
    return this.reporting(MANUAL_BACKUP_ERROR.DATABASE_TOOL_FAILED, () =>
      pgDump(this.config.database.url, {
        signal,
        timeoutMs: TOOL_TIME_LIMIT_MS.DUMP,
      }),
    );
  }

  saveSafetyCopy(signal: AbortSignal): Promise<string> {
    const storage = this.config.local;
    if (!storage) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.MANAGED_BY_ENVIRONMENT);
    }
    return this.reporting(MANUAL_BACKUP_ERROR.SAFETY_BACKUP_FAILED, async () =>
      basename(
        await backupBeforeRestore(this.config.database.url, storage, {
          signal,
          timeoutMs: TOOL_TIME_LIMIT_MS.DUMP,
        }),
      ),
    );
  }

  load(dump: Buffer, signal: AbortSignal): Promise<void> {
    return this.reporting(MANUAL_BACKUP_ERROR.RESTORE_FAILED, () =>
      pgRestore(this.config.database.url, dump, {
        signal,
        timeoutMs: TOOL_TIME_LIMIT_MS.RESTORE,
      }),
    );
  }

  async migrate(): Promise<void> {
    const outcome = await applyMigrations(this.config.database.url);
    if (outcome !== MIGRATION_OUTCOME.APPLIED) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.RESTORE_FAILED);
    }
  }

  private async reporting<T>(
    code: ManualBackupErrorCode,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof PgToolError) && !(error instanceof BackupError)) {
        throw error;
      }
      this.logger.error(`Database tool failed: ${error.code}`);
      throw new ManualBackupError(code);
    }
  }
}
