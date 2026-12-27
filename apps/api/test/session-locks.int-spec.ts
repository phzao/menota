import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { sql } from 'drizzle-orm';

import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { pgDump } from '../src/shared/db/backup/pg-tools';
import { RestoreGate } from '../src/shared/settings/store/restore-gate';
import type { SessionLockKey } from '../src/shared/settings/store/session-lock';
import {
  acquireSessionLock,
  createLockPool,
  SESSION_LOCK_KEY,
} from '../src/shared/settings/store/session-lock';
import { SettingsLock } from '../src/shared/settings/store/settings-lock';

import type { IssuanceTestApp } from './support/issuance-test-app';
import {
  createIssuanceTestApp,
  issuanceInput,
  provisionIdentity,
  resetDatabase,
} from './support/issuance-test-app';

const LEASE_MS = 60_000;
const EXECUTABLE = 0o755;
const RESTORING = {
  code: 'not_ready',
  details: [expect.objectContaining({ code: 'restore_in_progress' })],
};

let app: IssuanceTestApp;
let identity: KeyIdentity;

beforeAll(async () => {
  app = await createIssuanceTestApp();
});

afterAll(async () => {
  await app?.module.close();
});

beforeEach(async () => {
  await resetDatabase(app.connection);
  identity = await provisionIdentity(app);
});

function databaseUrl(): string {
  return String(process.env.DATABASE_URL);
}

function allocate(idempotencyKey: string) {
  return app.repository.allocate({
    contributorId: identity.contributorIds[0],
    apiKeyId: identity.id,
    idempotencyKey,
    requestSha256: idempotencyKey,
    originalRequestSha256: null,
    replacesOperationId: null,
    series: '1',
    seriesFromSettings: false,
    environment: 'restricted',
    layout: 'test-layout',
    summary: {
      takerDocument: null,
      takerName: null,
      serviceAmount: null,
      issuedAt: null,
      serviceDescription: null,
    },
    dpsIdFor: (number) => `DPS-${idempotencyKey}-${number}`,
  });
}

function sign(operationId: string) {
  return app.repository.saveSigned({
    operationId,
    signedXml: '<DPS/>',
    sha256: 'a'.repeat(64),
    certificateDigest: 'c'.repeat(64),
  });
}

function claim(operationId: string) {
  return app.repository.claim({
    operationId,
    apiKeyId: identity.id,
    leaseMs: LEASE_MS,
    configurationRevision: null,
  });
}

async function dropLockConnection(key: SessionLockKey): Promise<void> {
  await app.connection.db.execute(
    sql`SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND objid = ${key}`,
  );
}

describe('Restore gate', () => {
  it('refuses every step while another process restores', async () => {
    const pool = createLockPool(databaseUrl());
    const allocated = await allocate('allocated');
    const signed = await allocate('signed');
    await sign(signed.id);
    const claimable = await allocate('claimed');
    await sign(claimable.id);
    const claimed = await claim(claimable.id);
    if (!claimed) throw new Error('The operation was not claimed');

    const lock = await acquireSessionLock(pool, SESSION_LOCK_KEY.RESTORE);
    try {
      await expect(allocate('new')).rejects.toMatchObject(RESTORING);
      await expect(sign(allocated.id)).rejects.toMatchObject(RESTORING);
      await expect(claim(signed.id)).rejects.toMatchObject(RESTORING);
      await expect(
        app.repository.renewLease({
          operationId: claimable.id,
          owner: claimed.owner,
          attemptNumber: claimed.operation.attemptNumber,
          leaseExpiresAt: claimed.leaseExpiresAt,
          leaseMs: LEASE_MS,
        }),
      ).rejects.toMatchObject(RESTORING);
    } finally {
      await lock.release();
      await pool.end();
    }

    await expect(allocate('new')).resolves.toMatchObject({
      state: 'allocated',
    });
  });

  it('stays closed in this process after losing the connection', async () => {
    const gate = app.module.get(RestoreGate);
    await gate.close();
    try {
      await dropLockConnection(SESSION_LOCK_KEY.RESTORE);
      await expect(allocate('after-loss')).rejects.toMatchObject(RESTORING);
      await expect(
        app.module.get(SettingsLock).run(async () => undefined),
      ).rejects.toMatchObject({ code: 'restore_in_progress' });
    } finally {
      await gate.reopen();
    }

    await expect(allocate('after-loss')).resolves.toBeDefined();
  });

  it('does not make transmissions wait for each other', async () => {
    const gate = app.module.get(RestoreGate);
    await app.connection.db.transaction(async (tx) => {
      expect(await gate.allows(tx)).toBe(true);
      await expect(allocate('simultaneous')).resolves.toBeDefined();
    });
  });
});

describe('Maintenance lock', () => {
  it('does not block an invoice and keeps no transaction open', async () => {
    await app.module.get(SettingsLock).run(async () => {
      const issued = await app.issuer.issue({
        input: issuanceInput(identity.contributorIds[0]),
        idempotencyKey: 'during-maintenance',
        identity,
      });
      const idle = await app.connection.db.execute(
        sql`SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
            WHERE l.locktype = 'advisory' AND l.objid = ${SESSION_LOCK_KEY.SETTINGS}
              AND a.state = 'idle in transaction'`,
      );

      expect(issued.id).toEqual(expect.any(String));
      expect(idle.rows).toHaveLength(0);
    });
  });

  it('reports the loss and lets the work result through', async () => {
    const lock = app.module.get(SettingsLock);
    const result = await lock.run(async (hold) => {
      await dropLockConnection(SESSION_LOCK_KEY.SETTINGS);
      await expect(hold.assertHeld()).rejects.toMatchObject({
        code: 'settings_lock_lost',
      });
      expect(hold.signal.aborted).toBe(true);
      return 'finished';
    });

    expect(result).toBe('finished');
    await expect(lock.run(async () => 'again')).resolves.toBe('again');
  });
});

describe('Database tools', () => {
  const originalPath = process.env.PATH;
  let directory: string;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'me-nota-slow-tool-'));
    const tool = join(directory, 'pg_dump');
    writeFileSync(tool, '#!/bin/sh\nexec sleep 30\n');
    chmodSync(tool, EXECUTABLE);
    process.env.PATH = `${directory}${delimiter}${originalPath}`;
  });

  afterAll(() => {
    process.env.PATH = originalPath;
    rmSync(directory, { recursive: true, force: true });
  });

  it('stops at the time limit', async () => {
    await expect(
      pgDump(databaseUrl(), { timeoutMs: 100 }),
    ).rejects.toMatchObject({ code: 'postgres_tool_interrupted' });
  });

  it('stops when the lock is lost', async () => {
    const loss = new AbortController();
    const dump = pgDump(databaseUrl(), { signal: loss.signal });
    loss.abort();

    await expect(dump).rejects.toMatchObject({
      code: 'postgres_tool_interrupted',
    });
  });
});
