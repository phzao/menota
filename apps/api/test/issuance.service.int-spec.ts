import { sql } from 'drizzle-orm';

import type { AppConfig } from '../src/config/app-config';
import { APP_CONFIG } from '../src/config/app-config';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { OperationSituationService } from '../src/modules/issuance/application/operation-situation.service';
import { RequestIssuanceService } from '../src/modules/issuance/application/request-issuance.service';
import { ReviewRejectionService } from '../src/modules/issuance/application/review-rejection.service';
import type {
  IssuanceRequest,
  OperationView,
} from '../src/modules/issuance/domain/issuance.types';
import { hashIssuanceRequest } from '../src/modules/issuance/domain/operation-rules';
import type { IssuerProfileProvider } from '../src/modules/issuer/domain/ports/issuer-profile.provider';
import { ISSUER_PROFILE_PROVIDER } from '../src/modules/issuer/domain/ports/issuer-profile.provider';
import { PERMISSION } from '../src/shared/access/permissions';
import { RECONCILIATION_POLICY } from '../src/shared/operations/operation-policy';
import { TransportError } from '../src/shared/sefin/mtls-client.port';

import {
  authorizedReply,
  crashBeforeNextSubmission,
  SimulatedCrash,
  statusReply,
} from './support/fakes';
import type { IssuanceTestApp } from './support/issuance-test-app';
import {
  createIssuanceTestApp,
  expireLease,
  issuanceInput,
  provisionIdentity,
  resetDatabase,
} from './support/issuance-test-app';

const ACCESS_KEY = '4'.repeat(50);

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
  app.gateway.submissions = 0;
  app.gateway.environments = [];
  app.gateway.credentials = [];
  app.gateway.submitReply = statusReply(500);
  app.gateway.findReply = statusReply(404);
  app.gateway.retrieveReply = statusReply(404);
  app.certificates.available = true;
  app.certificates.generation = 0;
  identity = await provisionIdentity(app);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function issue(idempotencyKey: string, caller: KeyIdentity = identity) {
  return app.issuer.issue({
    input: issuanceInput(caller.contributorIds[0]),
    idempotencyKey,
    identity: caller,
  });
}

describe('Issuance use cases with PostgreSQL', () => {
  it('issues a replacement with a distinct DPS and links its original operation', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);
    const original = await issue('original-for-substitution');
    const replacementKey = '5'.repeat(50);
    app.gateway.submitReply = authorizedReply(replacementKey);

    const command = {
      originalOperationId: original.id,
      input: issuanceInput(identity.contributorIds[0]),
      idempotencyKey: 'replacement-once',
      reasonCode: '99' as const,
      reason: 'Correction of service details',
      identity,
    };

    const replacement = await app.issuer.substitute(command);
    const retried = await app.issuer.substitute(command);

    expect(replacement.state).toBe('authorized');
    expect(replacement.accessKey).toBe(replacementKey);
    expect(replacement.replacesOperationId).toBe(original.id);
    expect(replacement.dpsId).not.toBe(original.dpsId);
    expect(retried.id).toBe(replacement.id);
    expect(app.gateway.submissions).toBe(2);

    await expect(
      app.issuer.substitute({
        ...command,
        idempotencyKey: 'another-replacement',
      }),
    ).rejects.toMatchObject({ code: 'operation_conflict' });
  });

  describe('after an earlier substitution of the same invoice', () => {
    let original: OperationView;

    beforeEach(async () => {
      app.gateway.submitReply = authorizedReply(ACCESS_KEY);
      original = await issue('substituted-original');
      app.gateway.submitReply = statusReply(500);
    });

    function substitute(idempotencyKey: string) {
      return app.issuer.substitute({
        originalOperationId: original.id,
        input: issuanceInput(identity.contributorIds[0]),
        idempotencyKey,
        reasonCode: '99',
        reason: 'Correction of service details',
        identity,
      });
    }

    async function moveTo(id: string, state: string): Promise<void> {
      await app.connection.db.execute(
        sql`UPDATE nfse_operations SET state = ${state} WHERE id = ${id}`,
      );
    }

    it.each(['discarded', 'rejected'])(
      'allows another one when it was %s',
      async (state) => {
        const first = await substitute('first');
        await moveTo(first.id, state);

        const second = await substitute('second');

        expect(second.id).not.toBe(first.id);
        expect(second.replacesOperationId).toBe(original.id);
      },
    );

    it.each([
      ['allocated', 'substitution_in_progress'],
      ['signed', 'substitution_in_progress'],
      ['submitting', 'substitution_in_progress'],
      ['uncertain', 'substitution_in_progress'],
      ['needs_attention', 'substitution_in_progress'],
      ['authorized', 'substitution_authorized'],
    ])('refuses another one while it is %s', async (state, code) => {
      const first = await substitute('first');
      await moveTo(first.id, state);

      await expect(substitute('second')).rejects.toMatchObject({
        code: 'operation_conflict',
        details: [expect.objectContaining({ code, message: first.id })],
      });
    });

    it('refuses another one after an unconfirmed manual rejection', async () => {
      const first = await substitute('first');
      await moveTo(first.id, 'needs_attention');
      const operator = await provisionIdentity(app, { isOperator: true });
      await app.resolver.resolve({
        operationId: first.id,
        identity: operator,
        outcome: 'rejected',
        evidence: 'Synthetic evidence of the rejection',
        accessKey: null,
      });

      await expect(substitute('second')).rejects.toMatchObject({
        code: 'operation_conflict',
        details: [
          expect.objectContaining({ code: 'manual_rejection_unconfirmed' }),
        ],
      });
    });

    describe('when it was rejected manually', () => {
      const EVIDENCE = 'Synthetic evidence of the rejection';
      const REPLACEMENT_KEY = '5'.repeat(50);
      let operator: KeyIdentity;
      let first: OperationView;

      beforeEach(async () => {
        operator = await provisionIdentity(app, { isOperator: true });
        first = await substitute('first');
        await moveTo(first.id, 'needs_attention');
        await app.resolver.resolve({
          operationId: first.id,
          identity: operator,
          outcome: 'rejected',
          evidence: EVIDENCE,
          accessKey: null,
        });
      });

      function review() {
        return {
          operationId: first.id,
          identity: operator,
          evidence: EVIDENCE,
        };
      }

      function answerAuthorized(): void {
        app.gateway.findReply = statusReply(200, {
          chaveAcesso: REPLACEMENT_KEY,
        });
        app.gateway.retrieveReply = authorizedReply(REPLACEMENT_KEY);
      }

      function situationOf(id: string) {
        return app.module.get(OperationSituationService).get(id, operator);
      }

      it('releases the original after SEFIN confirms the DPS does not exist', async () => {
        const rejections = app.module.get(ReviewRejectionService);
        app.gateway.findReply = statusReply(404, {
          erro: { codigo: 'E2404' },
        });

        await rejections.confirm(review());
        const second = await substitute('second');

        expect(second.replacesOperationId).toBe(original.id);
        await expect(situationOf(first.id)).resolves.toMatchObject({
          manualRejection: 'confirmed',
        });
      });

      it.each([
        ['a generic 404', statusReply(404)],
        ['a server error', statusReply(500)],
      ])('keeps blocking after %s', async (_label, reply) => {
        const rejections = app.module.get(ReviewRejectionService);
        app.gateway.findReply = reply;

        await expect(rejections.confirm(review())).rejects.toMatchObject({
          code: 'rejection_unconfirmed',
        });
        await expect(rejections.correct(review())).rejects.toMatchObject({
          code: 'authorization_unconfirmed',
        });
        await expect(substitute('second')).rejects.toMatchObject({
          code: 'operation_conflict',
        });
      });

      it('requires permission to resolve operations', async () => {
        await expect(
          app.module
            .get(ReviewRejectionService)
            .confirm({ ...review(), identity }),
        ).rejects.toMatchObject({ code: 'not_authorized' });
      });

      it('corrects it to authorized and never confirms the rejection again', async () => {
        const rejections = app.module.get(ReviewRejectionService);
        answerAuthorized();

        await expect(rejections.confirm(review())).rejects.toMatchObject({
          code: 'authorization_found',
        });
        const corrected = await rejections.correct(review());

        expect(corrected).toMatchObject({
          state: 'authorized',
          accessKey: REPLACEMENT_KEY,
        });
        await expect(rejections.confirm(review())).rejects.toMatchObject({
          code: 'invalid_transition',
        });
        expect(app.gateway.submissions).toBe(2);
      });

      it.each([
        ['signed', 'discarded', 'replaced'],
        ['uncertain', 'uncertain', 'conflict'],
        ['authorized', 'authorized', 'conflict'],
      ])(
        'corrects it while another substitution is %s',
        async (state, expected, status) => {
          const rejections = app.module.get(ReviewRejectionService);
          app.gateway.findReply = statusReply(404, {
            erro: { codigo: 'E2404' },
          });
          await rejections.confirm(review());
          const second = await substitute('second');
          await app.connection.db.execute(
            sql`UPDATE nfse_operations SET state = ${state}, attempt_number = ${state === 'signed' ? 0 : 1} WHERE id = ${second.id}`,
          );
          answerAuthorized();

          await rejections.correct(review());

          const other = await app.repository.findOperation(second.id);
          const situation = await situationOf(original.id);
          expect(other?.state).toBe(expected);
          expect(situation.substitutionGroups).toEqual([
            expect.objectContaining({ status }),
          ]);
        },
      );
    });

    it('allocates only one of two simultaneous substitutions', async () => {
      const results = await Promise.allSettled([
        substitute('left'),
        substitute('right'),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
    });

    it('returns one operation for two simultaneous equal requests', async () => {
      const [left, right] = await Promise.all([
        substitute('same'),
        substitute('same'),
      ]);

      expect(left.id).toBe(right.id);
    });
  });

  describe('when the client repeats a request', () => {
    const TAKER = { cnpj: '11222333000181', name: 'Synthetic taker' };

    function send(
      idempotencyKey: string,
      overrides: Partial<IssuanceRequest> = {},
      caller: KeyIdentity = identity,
    ) {
      return app.module.get(RequestIssuanceService).issue({
        request: {
          ...issuanceInput(identity.contributorIds[0]),
          taker: TAKER,
          ...overrides,
        },
        idempotencyKey,
        identity: caller,
      });
    }

    it.each([
      'submitting',
      'authorized',
      'rejected',
      'uncertain',
      'needs_attention',
      'discarded',
    ])('returns the %s operation without transmitting', async (state) => {
      const first = await send('replayed');
      await app.connection.db.execute(
        sql`UPDATE nfse_operations SET state = ${state}, lease_expires_at = clock_timestamp() + interval '1 minute' WHERE id = ${first.id}`,
      );

      const repeated = await send('replayed');

      expect(repeated).toMatchObject({ id: first.id, state });
      expect(app.gateway.submissions).toBe(1);
    });

    it('resumes a signed operation with the same document', async () => {
      crashBeforeNextSubmission(app.repository);
      await expect(send('resumed')).rejects.toBeInstanceOf(SimulatedCrash);
      const before = await app.repository.findByIdempotency(
        identity.id,
        'resumed',
      );
      app.gateway.submitReply = authorizedReply(ACCESS_KEY);

      const resumed = await send('resumed');
      const after = await app.repository.findOperation(resumed.id);

      expect(before?.state).toBe('signed');
      expect(resumed.state).toBe('authorized');
      expect(after?.signedXml).toBe(before?.signedXml);
      expect(app.gateway.submissions).toBe(1);
    });

    it('names the existing operation when the content differs', async () => {
      const first = await send('different');

      await expect(
        send('different', { competenceDate: '2026-12-06' }),
      ).rejects.toMatchObject({
        code: 'idempotency_conflict',
        operationId: first.id,
      });
      expect(app.gateway.submissions).toBe(1);
    });

    it('creates one operation for simultaneous equal requests', async () => {
      const [left, right] = await Promise.all([
        send('simultaneous'),
        send('simultaneous'),
      ]);

      expect(left.id).toBe(right.id);
      expect(app.gateway.submissions).toBe(1);
    });

    it('finds an operation by its key only for the credential that sent it', async () => {
      const first = await send('looked-up');
      const other = await provisionIdentity(app);

      await expect(
        app.query.getByIdempotencyKey('looked-up', identity),
      ).resolves.toMatchObject({ id: first.id });
      await expect(
        app.query.getByIdempotencyKey('looked-up', other),
      ).rejects.toMatchObject({ code: 'not_found' });
    });

    function similar(idempotencyKey: string | null = null) {
      return app.query.similar(
        {
          contributorId: identity.contributorIds[0],
          environment: 'restricted',
          takerDocument: TAKER.cnpj,
          serviceAmount: '100.00',
          idempotencyKey,
        },
        identity,
      );
    }

    it.each([
      ['allocated', 1],
      ['signed', 1],
      ['submitting', 1],
      ['uncertain', 1],
      ['needs_attention', 1],
      ['authorized', 1],
      ['rejected', 0],
      ['discarded', 0],
    ])('reports %s invoices as similar: %i', async (state, expected) => {
      const first = await send('similar');
      await app.connection.db.execute(
        sql`UPDATE nfse_operations SET state = ${state} WHERE id = ${first.id}`,
      );

      expect((await similar()).items).toHaveLength(expected);
      expect((await similar('similar')).items).toHaveLength(0);
    });

    it('stops reporting a similar invoice after 24 hours', async () => {
      const first = await send('similar-window');
      const age = (hours: string) =>
        app.connection.db.execute(
          sql`UPDATE nfse_operations SET created_at = clock_timestamp() - ${hours}::interval WHERE id = ${first.id}`,
        );

      await age('23 hours 59 minutes');
      expect((await similar()).items).toHaveLength(1);
      await age('24 hours 1 minute');
      expect((await similar()).items).toHaveLength(0);
    });
  });

  it('refuses a CNPJ with letters on the February schema before allocating', async () => {
    const config = app.module.get<AppConfig>(APP_CONFIG);
    const { dpsSchemaPath } = config.nfse;
    config.nfse.dpsSchemaPath = '/synthetic/nt004-prod-20260209/DPS_v1.01.xsd';
    try {
      await expect(
        app.issuer.issue({
          input: {
            ...issuanceInput(identity.contributorIds[0]),
            taker: { cnpj: '12ABC34501DE35', name: 'Synthetic taker' },
          },
          idempotencyKey: 'letters-on-february-schema',
          identity,
        }),
      ).rejects.toMatchObject({
        code: 'invalid_input',
        details: [
          expect.objectContaining({
            path: 'taker.cnpj',
            code: 'alphanumeric_cnpj_unsupported',
          }),
        ],
      });
    } finally {
      config.nfse.dpsSchemaPath = dpsSchemaPath;
    }

    const allocated = await app.connection.db.execute(
      sql`SELECT id FROM nfse_operations`,
    );
    expect(allocated.rows).toHaveLength(0);
  });

  it('does not allow substituting an unconfirmed or unauthorized operation', async () => {
    app.gateway.submitReply = statusReply(500);
    const original = await issue('uncertain-original');
    app.gateway.submitReply = authorizedReply('5'.repeat(50));

    await expect(
      app.issuer.substitute({
        originalOperationId: original.id,
        input: issuanceInput(identity.contributorIds[0]),
        idempotencyKey: 'invalid-substitution',
        reasonCode: '99',
        identity,
      }),
    ).rejects.toMatchObject({ code: 'operation_conflict' });

    expect(app.gateway.submissions).toBe(1);
  });

  it('authorizes an issuance and stores the access key', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);

    const result = await issue('authorized');

    expect(result).toMatchObject({
      state: 'authorized',
      accessKey: ACCESS_KEY,
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('returns the same operation for a retried idempotency key without resubmitting', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);

    const first = await issue('retry');
    const second = await issue('retry');

    expect(second.id).toBe(first.id);
    expect(app.gateway.submissions).toBe(1);
  });

  it('rejects a different payload under the same idempotency key', async () => {
    await issue('conflict');

    await expect(
      app.issuer.issue({
        input: { ...issuanceInput(identity.contributorIds[0]), series: '2' },
        idempotencyKey: 'conflict',
        identity,
      }),
    ).rejects.toMatchObject({ code: 'idempotency_conflict' });
  });

  it('rejects the total-tax indicator for an ME/EPP issuer before allocating a DPS number', async () => {
    const input = issuanceInput(identity.contributorIds[0]);
    const { totalTaxPercentage: _percentage, ...values } = input.values;

    await expect(
      app.issuer.issue({
        input: { ...input, values: { ...values, totalTaxIndicator: '0' } },
        idempotencyKey: 'me-epp-indicator',
        identity,
      }),
    ).rejects.toMatchObject({ code: 'invalid_input' });

    const { rows } = await app.connection.db.execute(
      sql`SELECT id FROM nfse_operations`,
    );
    expect(rows).toHaveLength(0);
    expect(app.gateway.submissions).toBe(0);
  });

  it('reconciles an operation in its own environment after the configured environment changed', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E0712' } });
    const rejected = await issue('environment-switch');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'uncertain' WHERE id = ${rejected.id}`,
    );
    const config = app.module.get<AppConfig>(APP_CONFIG);
    config.nfse.environment = 'production';

    try {
      app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });
      await app.reconciler.reconcile(rejected.id, identity);
    } finally {
      config.nfse.environment = 'restricted';
    }

    expect(app.gateway.environments).toEqual(['restricted', 'restricted']);
  });

  it('recognizes a retry of an operation stored with the pre-issuer hash', async () => {
    const input = issuanceInput(identity.contributorIds[0]);
    const stored = await issue('legacy-hash');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET request_sha256 = ${hashIssuanceRequest(input)} WHERE id = ${stored.id}`,
    );

    const retried = await issue('legacy-hash');
    expect(retried.id).toBe(stored.id);
    expect(app.gateway.submissions).toBe(1);

    await expect(
      app.issuer.issue({
        input: { ...input, series: '2' },
        idempotencyKey: 'legacy-hash',
        identity,
      }),
    ).rejects.toMatchObject({ code: 'idempotency_conflict' });
  });

  it('returns an existing operation for a retry that today fails tax validation', async () => {
    const stored = await issue('old-indicator-request');
    const input = issuanceInput(identity.contributorIds[0]);
    const { totalTaxPercentage: _percentage, ...values } = input.values;
    const oldRequest = {
      ...input,
      values: { ...values, totalTaxIndicator: '0' as const },
    };
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET request_sha256 = ${hashIssuanceRequest(oldRequest)} WHERE id = ${stored.id}`,
    );

    const retried = await app.issuer.issue({
      input: oldRequest,
      idempotencyKey: 'old-indicator-request',
      identity,
    });

    expect(retried.id).toBe(stored.id);
    expect(app.gateway.submissions).toBe(1);
  });

  it('reads and reconciles existing operations without resolving the issuer profile', async () => {
    const uncertain = await issue('history');
    expect(uncertain.state).toBe('uncertain');
    const issuers = app.module.get<IssuerProfileProvider>(
      ISSUER_PROFILE_PROVIDER,
    );
    const resolve = jest.spyOn(issuers, 'resolve');

    await app.query.get(uncertain.id, identity);
    app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });
    await app.reconciler.reconcile(uncertain.id, identity);

    expect(resolve).not.toHaveBeenCalled();
  });

  it('records a transport failure as uncertain and never resubmits it', async () => {
    app.gateway.submitReply = new TransportError('timeout');

    const first = await issue('timeout');
    const retried = await issue('timeout');

    expect(first).toMatchObject({ state: 'uncertain', category: 'transport' });
    expect(retried.state).toBe('uncertain');
    expect(app.gateway.submissions).toBe(1);
  });

  it('records an E1235 schema rejection without resubmitting', async () => {
    app.gateway.submitReply = {
      status: 400,
      body: { erros: [{ Codigo: 'E1235' }] },
      malformed: false,
    };

    const first = await issue('invalid-schema');
    const retried = await issue('invalid-schema');

    expect(first).toMatchObject({
      state: 'rejected',
      category: 'business',
      governmentCode: 'E1235',
    });
    expect(retried.state).toBe('rejected');
    expect(app.gateway.submissions).toBe(1);
  });

  it('keeps an access failure uncertain at operation level', async () => {
    app.gateway.submitReply = statusReply(403);

    const result = await issue('forbidden');

    expect(result).toMatchObject({ state: 'uncertain', category: 'access' });
  });

  it('does not allocate a DPS number when the certificate is unavailable', async () => {
    app.certificates.available = false;

    await expect(issue('no-certificate')).rejects.toMatchObject({
      code: 'not_ready',
    });

    const operations = await app.connection.db.execute(
      sql`SELECT id FROM nfse_operations`,
    );
    expect(operations.rows).toHaveLength(0);
    expect(app.gateway.submissions).toBe(0);
  });

  it('signs and submits with the certificate loaded when the issuance started', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);
    const claim = app.repository.claim.bind(app.repository);
    jest.spyOn(app.repository, 'claim').mockImplementationOnce((command) => {
      app.certificates.replaceCertificate();
      return claim(command);
    });

    const result = await issue('certificate-replaced-mid-issuance');

    expect(result.state).toBe('authorized');
    expect(app.gateway.credentials).toEqual([
      expect.objectContaining({ passphrase: 'synthetic-0' }),
    ]);
  });

  it('submits a signed operation after a crash without signing it again', async () => {
    crashBeforeNextSubmission(app.repository);
    await expect(issue('crash-after-signing')).rejects.toBeInstanceOf(
      SimulatedCrash,
    );
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);

    const resumed = await issue('crash-after-signing');

    expect(resumed.state).toBe('authorized');
    expect(app.gateway.submissions).toBe(1);
  });

  it('refuses to submit a signed document whose digest no longer matches', async () => {
    crashBeforeNextSubmission(app.repository);
    await expect(issue('tampered')).rejects.toBeInstanceOf(SimulatedCrash);
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET signed_xml = '<DPS>changed</DPS>'`,
    );

    await expect(issue('tampered')).rejects.toMatchObject({
      code: 'document_invalid',
    });
    expect(app.gateway.submissions).toBe(0);
  });

  it('submits once when two instances issue the same key concurrently', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);

    const results = await Promise.all([
      issue('concurrent'),
      issue('concurrent'),
    ]);

    expect(results[0].id).toBe(results[1].id);
    expect(app.gateway.submissions).toBe(1);
  });

  it('recovers a crash after submitting was committed as uncertain, without resending', async () => {
    crashBeforeNextSubmission(app.repository);
    await expect(issue('crash-before-send')).rejects.toBeInstanceOf(
      SimulatedCrash,
    );
    const [row] = (
      await app.connection.db.execute(sql`SELECT id FROM nfse_operations`)
    ).rows;
    const operationId = String(row?.id);

    const claimed = await app.repository.claim({
      operationId,
      apiKeyId: identity.id,
      leaseMs: 60_000,
      configurationRevision: null,
    });
    expect(claimed).not.toBeNull();
    await expireLease(app.connection, operationId);

    const recovered = await app.query.get(operationId, identity);
    const retried = await issue('crash-before-send');

    expect(recovered.state).toBe('uncertain');
    expect(retried.state).toBe('uncertain');
    expect(app.gateway.submissions).toBe(0);
  });

  it('reconciles an authorization whose result was lost before persisting', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);
    jest
      .spyOn(app.repository, 'finish')
      .mockRejectedValueOnce(new Error('process crashed'));

    await expect(issue('lost-result')).rejects.toThrow('process crashed');

    const [row] = (
      await app.connection.db.execute(
        sql`SELECT id, state FROM nfse_operations`,
      )
    ).rows;
    const operationId = String(row?.id);
    expect(row?.state).toBe('submitting');

    await expireLease(app.connection, operationId);
    app.gateway.findReply = statusReply(200, { chaveAcesso: ACCESS_KEY });
    app.gateway.retrieveReply = authorizedReply(ACCESS_KEY);

    const reconciled = await app.reconciler.reconcile(operationId, identity);

    expect(reconciled).toMatchObject({
      state: 'authorized',
      accessKey: ACCESS_KEY,
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it.each([
    ['HTTP 404', { ...authorizedReply(ACCESS_KEY), status: 404 }],
    ['HTTP 500', { ...authorizedReply(ACCESS_KEY), status: 500 }],
    ['a malformed body', { ...authorizedReply(ACCESS_KEY), malformed: true }],
    ['another access key', authorizedReply('5'.repeat(50))],
    ['another DPS', authorizedReply(ACCESS_KEY, 'DPS-of-another-invoice')],
    ['no XML', statusReply(200, {})],
  ])('keeps the operation pending when SEFIN answers %s', async (_, reply) => {
    const uncertain = await issue('contradictory-lookup');
    app.gateway.findReply = statusReply(200, { chaveAcesso: ACCESS_KEY });
    app.gateway.retrieveReply = reply;

    const reconciled = await app.reconciler.reconcile(uncertain.id, identity);
    const [row] = (
      await app.connection.db.execute(
        sql`SELECT state, dps_id, attempt_number, reconciliation_count, nfse_xml, nfse_access_key
            FROM nfse_operations WHERE id = ${uncertain.id}`,
      )
    ).rows;

    expect(reconciled.state).toBe('uncertain');
    expect(row).toEqual({
      state: 'uncertain',
      dps_id: uncertain.dpsId,
      attempt_number: 1,
      reconciliation_count: 1,
      nfse_xml: null,
      nfse_access_key: null,
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('never authorizes a submission answered with the NFS-e of another DPS', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY, 'DPS-of-another');

    const issued = await issue('mismatched-submission');
    const repeated = await issue('mismatched-submission');

    expect(issued.state).toBe('uncertain');
    expect(repeated.id).toBe(issued.id);
    expect(app.gateway.submissions).toBe(1);
  });

  it('does not transmit after losing the lease', async () => {
    const claim = app.repository.claim.bind(app.repository);
    jest
      .spyOn(app.repository, 'claim')
      .mockImplementationOnce(async (input) => {
        const claimed = await claim(input);
        await expireLease(app.connection, input.operationId);
        return claimed;
      });

    const issued = await issue('lost-lease');
    const repeated = await issue('lost-lease');

    expect(issued.state).toBe('uncertain');
    expect(repeated.state).toBe('uncertain');
    expect(app.gateway.submissions).toBe(0);
  });

  it('reconciles a previous E1235 as rejected after SEFIN confirms E2404', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E1235' } });
    const uncertain = await issue('invalid-layout-legacy');
    expect(uncertain.state).toBe('rejected');

    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'uncertain' WHERE id = ${uncertain.id}`,
    );

    app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });
    const reconciled = await app.reconciler.reconcile(uncertain.id, identity);
    expect(reconciled).toMatchObject({
      state: 'rejected',
      governmentCode: 'E1235',
      category: 'business',
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('reconciles a previous E0008 as rejected only after SEFIN confirms E2404', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E0008' } });
    const rejected = await issue('future-emission-date');
    expect(rejected).toMatchObject({
      state: 'rejected',
      governmentCode: 'E0008',
    });

    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'uncertain' WHERE id = ${rejected.id}`,
    );

    app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });
    const reconciled = await app.reconciler.reconcile(rejected.id, identity);
    expect(reconciled).toMatchObject({
      state: 'rejected',
      governmentCode: 'E0008',
      category: 'business',
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('reconciles a previous E0712 as rejected only after SEFIN confirms E2404', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E0712' } });
    const rejected = await issue('me-epp-total-tax-indicator');
    expect(rejected).toMatchObject({
      state: 'rejected',
      governmentCode: 'E0712',
    });

    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'uncertain' WHERE id = ${rejected.id}`,
    );

    app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });
    const reconciled = await app.reconciler.reconcile(rejected.id, identity);
    expect(reconciled).toMatchObject({
      state: 'rejected',
      governmentCode: 'E0712',
      category: 'business',
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('fences a late response after the lease expired and the next owner reconciled', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);
    app.gateway.holdNextSubmission();

    const inFlight = issue('late-response');
    await new Promise((resolve) => setImmediate(resolve));
    while (app.gateway.submissions === 0) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    const [row] = (
      await app.connection.db.execute(sql`SELECT id FROM nfse_operations`)
    ).rows;
    const operationId = String(row?.id);
    await expireLease(app.connection, operationId);
    expect((await app.query.get(operationId, identity)).state).toBe(
      'uncertain',
    );

    app.gateway.release();
    const late = await inFlight;

    expect(late.state).toBe('uncertain');
    expect(app.gateway.submissions).toBe(1);
  });

  it('moves exhausted reconciliation to needs_attention and allows evidence-based resolution', async () => {
    app.gateway.submitReply = new TransportError('network_error');
    const uncertain = await issue('exhausted');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET reconciliation_count = 12 WHERE id = ${uncertain.id}`,
    );

    const attention = await app.reconciler.reconcile(uncertain.id, identity);
    expect(attention.state).toBe('needs_attention');

    await expect(
      app.resolver.resolve({
        operationId: uncertain.id,
        identity,
        outcome: 'rejected',
        evidence: 'Portal lookup shows no NFS-e',
        accessKey: null,
      }),
    ).rejects.toMatchObject({ code: 'not_authorized' });

    const operator = {
      ...identity,
      permissions: [...identity.permissions, PERMISSION.RESOLVE_OPERATIONS],
    };
    const resolved = await app.resolver.resolve({
      operationId: uncertain.id,
      identity: operator,
      outcome: 'authorized',
      evidence: 'Confirmed in the government portal',
      accessKey: ACCESS_KEY,
    });

    expect(resolved).toMatchObject({
      state: 'authorized',
      accessKey: ACCESS_KEY,
    });
  });

  it('hides operations of other contributors', async () => {
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);
    const result = await issue('scoped');
    const stranger = { ...identity, contributorIds: [] };

    await expect(app.query.get(result.id, stranger)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
describe('Reconciliation counts only answered SEFIN lookups', () => {
  async function counters(operationId: string) {
    const { rows } = await app.connection.db.execute(
      sql`SELECT state, reconciliation_count FROM nfse_operations WHERE id = ${operationId}`,
    );
    return rows[0];
  }

  function makeDue(operationId: string) {
    return app.connection.db.execute(
      sql`UPDATE nfse_operations SET next_reconciliation_at = NULL WHERE id = ${operationId}`,
    );
  }

  it('does not count a lookup when only the claim happened', async () => {
    const uncertain = await issue('claim-only');

    await app.repository.claimReconciliation(
      uncertain.id,
      RECONCILIATION_POLICY,
    );

    expect(await counters(uncertain.id)).toMatchObject({
      state: 'uncertain',
      reconciliation_count: 0,
    });
  });

  it('does not count a lookup that SEFIN did not answer', async () => {
    const uncertain = await issue('unanswered');
    app.gateway.findReply = new TransportError('network_error');

    await app.reconciler.reconcile(uncertain.id, identity);

    expect(await counters(uncertain.id)).toMatchObject({
      state: 'uncertain',
      reconciliation_count: 0,
    });
  });

  it('consults SEFIN before moving an old operation to needs_attention', async () => {
    const uncertain = await issue('offline-30h');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET created_at = clock_timestamp() - interval '30 hours' WHERE id = ${uncertain.id}`,
    );
    app.gateway.findReply = new TransportError('network_error');
    await app.reconciler.reconcile(uncertain.id, identity);
    expect((await counters(uncertain.id))?.state).toBe('uncertain');

    await makeDue(uncertain.id);
    app.gateway.findReply = statusReply(404);
    const consulted = await app.reconciler.reconcile(uncertain.id, identity);
    expect(consulted.state).toBe('uncertain');
    expect((await counters(uncertain.id))?.reconciliation_count).toBe(1);

    await makeDue(uncertain.id);
    const attention = await app.reconciler.reconcile(uncertain.id, identity);
    expect(attention.state).toBe('needs_attention');
  });

  it('applies the interval to rule rejections as well', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E0712' } });
    const rejected = await issue('rule-interval');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'uncertain' WHERE id = ${rejected.id}`,
    );
    app.gateway.findReply = statusReply(500);

    await app.reconciler.reconcile(rejected.id, identity);
    const lookups = app.gateway.environments.length;
    await app.reconciler.reconcile(rejected.id, identity);

    expect(app.gateway.environments).toHaveLength(lookups);
  });

  it('authorizes an operation in needs_attention when SEFIN confirms it', async () => {
    const uncertain = await issue('attention-authorized');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'needs_attention', reconciliation_count = 12 WHERE id = ${uncertain.id}`,
    );
    app.gateway.findReply = statusReply(200, { chaveAcesso: ACCESS_KEY });
    app.gateway.retrieveReply = authorizedReply(ACCESS_KEY);

    const reconciled = await app.reconciler.reconcile(uncertain.id, identity);

    expect(reconciled).toMatchObject({
      state: 'authorized',
      accessKey: ACCESS_KEY,
    });
    expect(app.gateway.submissions).toBe(1);
  });

  it('keeps a needs_attention rule rejection for manual resolution', async () => {
    app.gateway.submitReply = statusReply(400, { erro: { codigo: 'E0712' } });
    const rejected = await issue('attention-rule');
    await app.connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'needs_attention' WHERE id = ${rejected.id}`,
    );
    app.gateway.findReply = statusReply(404, { erro: { codigo: 'E2404' } });

    const result = await app.reconciler.reconcile(rejected.id, identity);

    expect(result.state).toBe('needs_attention');
  });

  it('keeps the reconciliation turn when the certificate is unavailable', async () => {
    const uncertain = await issue('reconcile-without-certificate');
    await makeDue(uncertain.id);
    app.certificates.available = false;

    await expect(
      app.reconciler.reconcile(uncertain.id, identity),
    ).rejects.toMatchObject({ code: 'not_ready' });
    app.certificates.available = true;
    const lookupsBefore = app.gateway.environments.length;
    await app.reconciler.reconcile(uncertain.id, identity);

    expect(app.gateway.environments.length).toBe(lookupsBefore + 1);
  });
});

describe('Certificate replaced between signing and submission', () => {
  const EVIDENCE = 'Certificate renewed by the accountant';

  async function signedWithPreviousCertificate(key: string) {
    crashBeforeNextSubmission(app.repository);
    await expect(issue(key)).rejects.toBeInstanceOf(SimulatedCrash);
    app.certificates.replaceCertificate();
    const operation = await app.repository.findByIdempotency(identity.id, key);
    if (!operation) throw new Error('Signed operation was not stored');
    return operation;
  }

  it('blocks the submission and keeps the signed document', async () => {
    const operation = await signedWithPreviousCertificate(
      'certificate-blocked',
    );

    await expect(issue('certificate-blocked')).rejects.toMatchObject({
      code: 'certificate_changed',
    });

    const current = await app.repository.findOperation(operation.id);
    expect(current).toMatchObject({
      state: 'signed',
      signedXml: operation.signedXml,
    });
    expect(app.gateway.submissions).toBe(0);
  });

  it('transmits with the new certificate after an operator accepts it', async () => {
    const operation = await signedWithPreviousCertificate(
      'certificate-accepted',
    );
    const operator = await provisionIdentity(app, { isOperator: true });
    app.gateway.submitReply = authorizedReply(ACCESS_KEY);

    const result = await app.certificateChanges.resolve({
      operationId: operation.id,
      identity: operator,
      action: 'transmit',
      evidence: EVIDENCE,
    });

    expect(result.state).toBe('authorized');
    expect(app.gateway.credentials).toEqual([
      expect.objectContaining({ passphrase: 'synthetic-1' }),
    ]);
  });

  it('discards the operation and keeps its DPS number consumed', async () => {
    const operation = await signedWithPreviousCertificate(
      'certificate-discarded',
    );
    const operator = await provisionIdentity(app, { isOperator: true });

    const result = await app.certificateChanges.resolve({
      operationId: operation.id,
      identity: operator,
      action: 'discard',
      evidence: EVIDENCE,
    });
    const next = await issue('after-discard');

    expect(result).toMatchObject({
      state: 'discarded',
      discardReason: 'certificate_changed',
    });
    expect((await issue('certificate-discarded')).state).toBe('discarded');
    expect(next.dpsId).not.toBe(operation.dpsId);
    expect(app.gateway.submissions).toBe(1);
  });

  it('requires an operator', async () => {
    const operation = await signedWithPreviousCertificate(
      'certificate-not-operator',
    );

    await expect(
      app.certificateChanges.resolve({
        operationId: operation.id,
        identity,
        action: 'discard',
        evidence: EVIDENCE,
      }),
    ).rejects.toMatchObject({ code: 'not_authorized' });
  });

  it('refuses to retransmit but discards an operation signed with the current certificate', async () => {
    crashBeforeNextSubmission(app.repository);
    await expect(issue('certificate-same')).rejects.toBeInstanceOf(
      SimulatedCrash,
    );
    const operation = await app.repository.findByIdempotency(
      identity.id,
      'certificate-same',
    );
    const operator = await provisionIdentity(app, { isOperator: true });

    await expect(
      app.certificateChanges.resolve({
        operationId: String(operation?.id),
        identity: operator,
        action: 'transmit',
        evidence: EVIDENCE,
      }),
    ).rejects.toMatchObject({ code: 'invalid_transition' });
    await expect(
      app.certificateChanges.resolve({
        operationId: String(operation?.id),
        identity: operator,
        action: 'discard',
        evidence: EVIDENCE,
      }),
    ).resolves.toMatchObject({
      state: 'discarded',
      discardReason: 'signed_discarded',
    });
    expect(app.gateway.submissions).toBe(0);
  });
});
