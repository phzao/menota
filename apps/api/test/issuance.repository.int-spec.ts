import { createHash, randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';

import type { NfseEnvironment } from '../src/config/app-config';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { IssuanceError } from '../src/modules/issuance/domain/issuance.types';
import type { OperationSummary } from '../src/modules/issuance/domain/operation-summary';
import type { OperationListQuery } from '../src/modules/issuance/domain/ports/issuance.repository';

import type { IssuanceTestApp } from './support/issuance-test-app';
import {
  createIssuanceTestApp,
  provisionIdentity,
  resetDatabase,
} from './support/issuance-test-app';

const LEASE_MS = 1000;
const SIGNING_DIGEST = 'c'.repeat(64);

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

const SUMMARY: OperationSummary = {
  takerDocument: '11222333000181',
  takerName: 'Synthetic taker',
  serviceAmount: '100.00',
  issuedAt: new Date('2026-12-20T13:00:00Z'),
  serviceDescription: 'Synthetic service',
};

function allocate(
  idempotencyKey: string,
  environment: NfseEnvironment = 'restricted',
  dpsIdFor = (number: string) => `DPS-${idempotencyKey}-${number}`,
  summary: OperationSummary = SUMMARY,
) {
  return app.repository.allocate({
    contributorId: identity.contributorIds[0],
    apiKeyId: identity.id,
    idempotencyKey,
    requestSha256: createHash('sha256').update(idempotencyKey).digest('hex'),
    originalRequestSha256: null,
    replacesOperationId: null,
    series: '1',
    seriesFromSettings: false,
    environment,
    layout: 'test-layout',
    summary,
    dpsIdFor,
  });
}

async function signed(idempotencyKey: string) {
  const operation = await allocate(idempotencyKey);
  const saved = await app.repository.saveSigned({
    operationId: operation.id,
    signedXml: '<DPS/>',
    sha256: 'a'.repeat(64),
    certificateDigest: SIGNING_DIGEST,
  });

  if (!saved) throw new Error('Operation was not signed');
  return saved;
}

describe('DrizzleIssuanceRepository', () => {
  it('numbers DPS independently per environment', async () => {
    const sharedId = (number: string) => `DPS-shared-${number}`;

    const restricted = await allocate('restricted-1', 'restricted', sharedId);
    const production = await allocate('production-1', 'production', sharedId);
    const next = await allocate('restricted-2', 'restricted', sharedId);

    expect(restricted).toMatchObject({ dpsNumber: '1', dpsId: 'DPS-shared-1' });
    expect(production).toMatchObject({ dpsNumber: '1', dpsId: 'DPS-shared-1' });
    expect(next.dpsNumber).toBe('2');
  });

  it('continues both environments from the counter shared before this version', async () => {
    await app.connection.db.execute(
      sql`INSERT INTO nfse_dps_counters (contributor_id, series, next_number) VALUES (${identity.contributorIds[0]}, '1', 6)`,
    );

    const restricted = await allocate('legacy-restricted', 'restricted');
    const production = await allocate('legacy-production', 'production');
    const next = await allocate('legacy-production-2', 'production');

    expect(restricted.dpsNumber).toBe('6');
    expect(production.dpsNumber).toBe('6');
    expect(next.dpsNumber).toBe('7');
  });

  it('keeps one operation and DPS ID for duplicate idempotency keys', async () => {
    const first = await allocate('same-key');
    const second = await allocate('same-key');

    expect(second.id).toBe(first.id);
    expect(second.dpsId).toBe(first.dpsId);
    expect(second.dpsNumber).toBe('1');
  });

  it('keeps one operation for concurrent duplicate idempotency keys', async () => {
    const results = await Promise.all([
      allocate('race-key'),
      allocate('race-key'),
      allocate('race-key'),
    ]);

    expect(new Set(results.map((operation) => operation.id)).size).toBe(1);
    expect((await allocate('next-key')).dpsNumber).toBe('2');
  });

  it('allocates successive DPS numbers on distinct operations', async () => {
    const first = await allocate('key-one');
    const second = await allocate('key-two');

    expect(first.dpsNumber).toBe('1');
    expect(second.dpsNumber).toBe('2');
  });

  it('allows only one submission claim and fences stale completions', async () => {
    const operation = await signed('claim-key');
    const claim = {
      operationId: operation.id,
      apiKeyId: identity.id,
      leaseMs: LEASE_MS,
      configurationRevision: null,
    };

    const claims = await Promise.all([
      app.repository.claim(claim),
      app.repository.claim(claim),
    ]);
    const winners = claims.filter((result) => result !== null);
    expect(winners).toHaveLength(1);
    const winner = winners[0];

    const stale = await app.repository.finish({
      operationId: operation.id,
      owner: randomUUID(),
      attemptNumber: winner.operation.attemptNumber,
      classification: {
        outcome: 'rejected',
        category: 'business',
        followUp: 'none',
        governmentCode: 'TEST',
      },
      httpStatus: 422,
      authorized: null,
    });
    expect(stale).toBeNull();

    const complete = await app.repository.finish({
      operationId: operation.id,
      owner: winner.owner,
      attemptNumber: winner.operation.attemptNumber,
      classification: {
        outcome: 'uncertain',
        category: 'transport',
        followUp: 'reconcile',
        governmentCode: null,
      },
      httpStatus: null,
      authorized: null,
    });
    expect(complete?.state).toBe('uncertain');
    expect(await app.repository.claim(claim)).toBeNull();
  });

  async function claimed(idempotencyKey: string) {
    const operation = await allocate(idempotencyKey);
    await app.repository.saveSigned({
      operationId: operation.id,
      signedXml: '<DPS/>',
      sha256: 'b'.repeat(64),
      certificateDigest: SIGNING_DIGEST,
    });
    const claim = await app.repository.claim({
      operationId: operation.id,
      apiKeyId: identity.id,
      leaseMs: LEASE_MS,
      configurationRevision: null,
    });
    if (!claim) throw new Error('The operation was not claimed');

    return {
      operationId: operation.id,
      owner: claim.owner,
      attemptNumber: claim.operation.attemptNumber,
      leaseExpiresAt: claim.leaseExpiresAt,
      leaseMs: LEASE_MS,
    };
  }

  it('renews a lease only once, even with microseconds in the deadline', async () => {
    const renewal = await claimed('renew-once');
    const [row] = (
      await app.connection.db.execute(
        sql`UPDATE nfse_operations
            SET lease_expires_at = date_trunc('milliseconds', lease_expires_at) + interval '123 microseconds'
            WHERE id = ${renewal.operationId}
            RETURNING lease_expires_at::text AS deadline`,
      )
    ).rows;
    const precise = { ...renewal, leaseExpiresAt: String(row?.deadline) };

    const results = await Promise.all([
      app.repository.renewLease(precise),
      app.repository.renewLease(precise),
    ]);

    expect(results.sort()).toEqual([false, true]);
    const operation = await app.repository.findOperation(renewal.operationId);
    expect(operation).toMatchObject({
      state: 'submitting',
      attemptNumber: renewal.attemptNumber,
    });
  });

  it('renews only once even if the server clock went back', async () => {
    const renewal = await claimed('renew-clock');
    const [row] = (
      await app.connection.db.execute(
        sql`UPDATE nfse_operations
            SET lease_expires_at = clock_timestamp() + interval '1 hour'
            WHERE id = ${renewal.operationId}
            RETURNING lease_expires_at::text AS deadline`,
      )
    ).rows;
    const ahead = { ...renewal, leaseExpiresAt: String(row?.deadline) };

    await expect(app.repository.renewLease(ahead)).resolves.toBe(true);
    await expect(app.repository.renewLease(ahead)).resolves.toBe(false);
  });

  it('refuses to renew an expired lease or the lease of someone else', async () => {
    const renewal = await claimed('renew-refused');

    await expect(
      app.repository.renewLease({ ...renewal, owner: randomUUID() }),
    ).resolves.toBe(false);
    await expect(
      app.repository.renewLease({
        ...renewal,
        attemptNumber: renewal.attemptNumber + 1,
      }),
    ).resolves.toBe(false);

    const [row] = (
      await app.connection.db.execute(
        sql`UPDATE nfse_operations
            SET lease_expires_at = clock_timestamp() - interval '1 second'
            WHERE id = ${renewal.operationId}
            RETURNING lease_expires_at::text AS deadline`,
      )
    ).rows;
    await expect(
      app.repository.renewLease({
        ...renewal,
        leaseExpiresAt: String(row?.deadline),
      }),
    ).resolves.toBe(false);
  });

  it('signs an operation only once', async () => {
    const operation = await allocate('state-key');
    const input = {
      operationId: operation.id,
      signedXml: '<DPS/>',
      sha256: 'b'.repeat(64),
      certificateDigest: SIGNING_DIGEST,
    };

    await expect(app.repository.saveSigned(input)).resolves.toMatchObject({
      state: 'signed',
    });
    await expect(app.repository.saveSigned(input)).resolves.toBeNull();
  });

  it('does not resolve an operation without the required state', async () => {
    const operation = await allocate('manual-key');

    await expect(
      app.repository.resolveManually({
        operationId: operation.id,
        apiKeyId: identity.id,
        outcome: 'rejected',
        evidence: 'Test evidence',
        accessKey: null,
      }),
    ).rejects.toBeInstanceOf(IssuanceError);
  });

  describe('operation listing', () => {
    const listQuery: Omit<OperationListQuery, 'contributorIds'> = {
      from: null,
      to: null,
      takerDocument: null,
      state: null,
      cancelledOnly: false,
      pendingOnly: false,
      offset: 0,
      limit: 10,
    };
    const dps = (key: string) => (number: string) => `DPS-${key}-${number}`;

    async function seed() {
      const older = await allocate('older', 'restricted', dps('older'), {
        ...SUMMARY,
        issuedAt: new Date('2026-11-02T12:00:00Z'),
      });
      const newer = await allocate('newer', 'restricted', dps('newer'), {
        ...SUMMARY,
        takerDocument: '12345678909',
        issuedAt: new Date('2026-12-21T12:00:00Z'),
      });
      return { older, newer };
    }

    it('lists newest first with the total and pagination', async () => {
      const { older, newer } = await seed();

      const page = await app.repository.list({
        ...listQuery,
        contributorIds: identity.contributorIds,
        limit: 1,
      });
      const next = await app.repository.list({
        ...listQuery,
        contributorIds: identity.contributorIds,
        offset: 1,
        limit: 1,
      });

      expect(page.total).toBe(2);
      expect(page.operations.map((operation) => operation.id)).toEqual([
        newer.id,
      ]);
      expect(next.operations.map((operation) => operation.id)).toEqual([
        older.id,
      ]);
      expect(page.operations[0]?.summary).toMatchObject({
        takerDocument: '12345678909',
        serviceAmount: '100.00',
      });
    });

    it('filters by period, taker and state', async () => {
      const { older, newer } = await seed();
      const ids = async (filter: Partial<OperationListQuery>) =>
        (
          await app.repository.list({
            ...listQuery,
            ...filter,
            contributorIds: identity.contributorIds,
          })
        ).operations.map((operation) => operation.id);

      expect(
        await ids({
          from: new Date('2026-12-01T00:00:00Z'),
          to: new Date('2027-01-01T00:00:00Z'),
        }),
      ).toEqual([newer.id]);
      expect(await ids({ takerDocument: '11222333000181' })).toEqual([
        older.id,
      ]);
      expect(await ids({ state: 'signed' })).toEqual([]);
      expect(await ids({ state: 'allocated' })).toHaveLength(2);
    });

    it('lists only operations with an accepted cancellation as cancelled', async () => {
      const { older, newer } = await seed();
      await app.connection.db.execute(
        sql`INSERT INTO nfse_events (operation_id, contributor_id, api_key_id, access_key, event_type, idempotency_key, request_hash, state, attempt_number, reconciliation_count)
            VALUES
              (${older.id}, ${identity.contributorIds[0]}, ${identity.id}, 'key-older', '101101', 'cancel-older', ${'d'.repeat(64)}, 'accepted', 1, 0),
              (${newer.id}, ${identity.contributorIds[0]}, ${identity.id}, 'key-newer', '101101', 'cancel-newer', ${'e'.repeat(64)}, 'rejected', 1, 0)`,
      );

      const cancelled = await app.repository.list({
        ...listQuery,
        contributorIds: identity.contributorIds,
        cancelledOnly: true,
      });
      const records = await app.repository.cancellations([older.id, newer.id]);

      expect(cancelled.operations.map((operation) => operation.id)).toEqual([
        older.id,
      ]);
      expect(records).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ operationId: older.id, state: 'accepted' }),
        ]),
      );
    });

    it('never lists operations of another contributor', async () => {
      await seed();

      const result = await app.repository.list({
        ...listQuery,
        contributorIds: [randomUUID()],
      });

      expect(result).toEqual({ operations: [], total: 0 });
    });
  });

  it('fills the summary of signed operations created before it existed', async () => {
    const operation = await signed('backfill-key');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET issued_at = NULL, taker_document = NULL WHERE id = ${operation.id}`,
    );

    const missing = await app.repository.missingSummary(null, 10);
    await app.repository.saveSummary(operation.id, SUMMARY);

    expect(missing.map((candidate) => candidate.id)).toEqual([operation.id]);
    expect(await app.repository.missingSummary(null, 10)).toEqual([]);
    expect(await app.repository.missingSummary(operation.id, 10)).toEqual([]);
  });

  it('lists pending operations and those with a pending cancellation', async () => {
    const waiting = await signed('pending-signed');
    const authorized = await allocate('pending-authorized');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'authorized' WHERE id = ${authorized.id}`,
    );
    const done = await allocate('pending-done');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'authorized' WHERE id = ${done.id}`,
    );
    await app.connection.db.execute(
      sql`INSERT INTO nfse_events (operation_id, contributor_id, api_key_id, access_key, event_type, idempotency_key, request_hash, state, attempt_number, reconciliation_count)
          VALUES (${authorized.id}, ${identity.contributorIds[0]}, ${identity.id}, 'key-pending', '101101', 'cancel-pending', ${'f'.repeat(64)}, 'uncertain', 1, 0)`,
    );

    const pending = await app.repository.list({
      contributorIds: identity.contributorIds,
      from: null,
      to: null,
      takerDocument: null,
      state: null,
      cancelledOnly: false,
      pendingOnly: true,
      offset: 0,
      limit: 10,
    });

    expect(pending.operations.map((operation) => operation.id).sort()).toEqual(
      [waiting.id, authorized.id].sort(),
    );
  });
});
