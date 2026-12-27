import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import { RestoreGate } from './restore-gate';
import {
  createLockPool,
  LockHold,
  SESSION_LOCK_KEY,
  withSessionLock,
} from './session-lock';

@Injectable()
export class SettingsLock implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly gate: RestoreGate,
  ) {
    this.pool = createLockPool(config.database.url);
  }

  // After a restore this process still has the previous secrets in memory.
  run<T>(work: (hold: LockHold) => Promise<T>): Promise<T> {
    return this.runDuringRestore((hold) => {
      this.gate.assertOpen();
      return work(hold);
    });
  }

  runDuringRestore<T>(work: (hold: LockHold) => Promise<T>): Promise<T> {
    return withSessionLock(this.pool, SESSION_LOCK_KEY.SETTINGS, work);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
