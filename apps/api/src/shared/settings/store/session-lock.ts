import { Logger } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { Pool } from 'pg';

import { hasErrorCode } from '@shared/errors/error-code';
import { isNativeError } from '@shared/errors/native-error';

import { SETTINGS_ERROR, SettingsError } from '../nfse-settings.port';

export const SESSION_LOCK_KEY = {
  SETTINGS: 7_241_005,
  RESTORE: 7_241_006,
} as const;

export type SessionLockKey =
  (typeof SESSION_LOCK_KEY)[keyof typeof SESSION_LOCK_KEY];

export interface LockHold {
  // Aborts when the connection that owns the lock is gone.
  readonly signal: AbortSignal;
  assertHeld(): Promise<void>;
}

export interface HeldLock extends LockHold {
  release(): Promise<void>;
}

const LOCK_CONNECTIONS = 1;
const LOCK_WAIT_MS = 15_000;
const QUERY_TIMEOUT_MS = 20_000;
const LOCK_NOT_AVAILABLE = '55P03';
const POOL_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';

const logger = new Logger('SessionLock');

function isLockWait(error: unknown): boolean {
  if (hasErrorCode(error) && error.code === LOCK_NOT_AVAILABLE) return true;
  if (!isNativeError(error)) return false;
  return (
    error.message.includes(POOL_TIMEOUT_MESSAGE) || isLockWait(error.cause)
  );
}

function acquisitionFailure(error: unknown): unknown {
  return isLockWait(error)
    ? new SettingsError(SETTINGS_ERROR.SETTINGS_BUSY)
    : error;
}

class SessionLock implements HeldLock {
  private readonly loss = new AbortController();

  constructor(
    private readonly client: PoolClient,
    private readonly key: SessionLockKey,
  ) {
    client.on('error', this.markLost);
    client.on('end', this.markLost);
  }

  get signal(): AbortSignal {
    return this.loss.signal;
  }

  // The lock lives as long as its session, so an answer proves both.
  async assertHeld(): Promise<void> {
    if (!this.signal.aborted) {
      try {
        await this.client.query('SELECT 1');
      } catch {
        this.markLost();
      }
    }
    if (this.signal.aborted) {
      throw new SettingsError(SETTINGS_ERROR.SETTINGS_LOCK_LOST);
    }
  }

  // Never throws: the protected work already has its own result.
  async release(): Promise<void> {
    let reusable = false;
    if (!this.signal.aborted) {
      try {
        await this.client.query('SELECT pg_advisory_unlock($1)', [this.key]);
        reusable = true;
      } catch {
        logger.warn('Lock not released; its connection was closed instead');
      }
    }
    this.client.off('error', this.markLost);
    this.client.off('end', this.markLost);
    this.client.release(!reusable);
  }

  private readonly markLost = (): void => {
    this.loss.abort(new SettingsError(SETTINGS_ERROR.SETTINGS_LOCK_LOST));
  };
}

// Session locks need a direct connection: they do not survive PgBouncer in
// transaction mode.
export function createLockPool(databaseUrl: string): Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: LOCK_CONNECTIONS,
    connectionTimeoutMillis: LOCK_WAIT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    keepAlive: true,
  });
  pool.on('error', () => undefined);
  pool.on('connect', (client) => {
    client.on('error', () => undefined);
  });
  return pool;
}

export async function acquireSessionLock(
  pool: Pool,
  key: SessionLockKey,
): Promise<HeldLock> {
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (error) {
    throw acquisitionFailure(error);
  }

  try {
    await client.query(`SET lock_timeout = '${LOCK_WAIT_MS}ms'`);
    await client.query('SELECT pg_advisory_lock($1)', [key]);
  } catch (error) {
    client.release(true);
    throw acquisitionFailure(error);
  }
  return new SessionLock(client, key);
}

export async function withSessionLock<T>(
  pool: Pool,
  key: SessionLockKey,
  work: (hold: LockHold) => Promise<T>,
): Promise<T> {
  const lock = await acquireSessionLock(pool, key);
  try {
    return await work(lock);
  } finally {
    await lock.release();
  }
}

// For commands, which own no long-lived pool.
export async function runWithSessionLock<T>(
  databaseUrl: string,
  key: SessionLockKey,
  work: (hold: LockHold) => Promise<T>,
): Promise<T> {
  const pool = createLockPool(databaseUrl);
  try {
    return await withSessionLock(pool, key, work);
  } finally {
    await pool.end();
  }
}

export function combinedHold(...holds: readonly LockHold[]): LockHold {
  return {
    signal: AbortSignal.any(holds.map((hold) => hold.signal)),
    assertHeld: async () => {
      for (const hold of holds) await hold.assertHeld();
    },
  };
}
