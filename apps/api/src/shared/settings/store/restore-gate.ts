import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import { Database } from '@shared/db/database.module';

import { SETTINGS_ERROR, SettingsError } from '../nfse-settings.port';

import {
  acquireSessionLock,
  createLockPool,
  HeldLock,
  LockHold,
  SESSION_LOCK_KEY,
} from './session-lock';

type Executor = Pick<Database, 'execute'>;

// Keeps fiscal documents from being created or sent while a restore replaces
// the database. The advisory lock covers other processes and outlives the
// tables. The flag covers this process even if the lock connection drops.
@Injectable()
export class RestoreGate implements OnApplicationShutdown {
  private readonly pool: Pool;
  private lock: HeldLock | null = null;
  private closed = false;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.pool = createLockPool(config.database.url);
  }

  assertOpen(): void {
    if (this.closed) {
      throw new SettingsError(SETTINGS_ERROR.RESTORE_IN_PROGRESS);
    }
  }

  // Shared and without waiting, so transmissions never wait for each other.
  async allows(tx: Executor): Promise<boolean> {
    if (this.closed) return false;

    const result = await tx.execute<{ allowed: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock_shared(${SESSION_LOCK_KEY.RESTORE}) AS allowed`,
    );
    return result.rows[0]?.allowed === true && !this.closed;
  }

  async close(): Promise<LockHold> {
    this.assertOpen();
    const lock = await acquireSessionLock(this.pool, SESSION_LOCK_KEY.RESTORE);
    this.closed = true;
    this.lock = lock;
    return lock;
  }

  // Only for a restore that changed nothing.
  async reopen(): Promise<void> {
    const lock = this.lock;
    this.lock = null;
    await lock?.release();
    this.closed = false;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.lock?.release();
    this.lock = null;
    await this.pool.end();
  }
}
