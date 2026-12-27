import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import type { AppConfig } from '../src/config/app-config';
import { ConfigModule } from '../src/config/config.module';
import { ApiKeyService } from '../src/modules/access/application/api-key.service';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { DPS_PREPARER } from '../src/modules/dps/domain/ports/dps-preparer';
import { EventService } from '../src/modules/events/application/event.service';
import type { CancelInput } from '../src/modules/events/domain/events.types';
import type {
  EventGateway,
  EventGatewayResponse,
} from '../src/modules/events/domain/ports/event.gateway';
import { EVENT_GATEWAY } from '../src/modules/events/domain/ports/event.gateway';
import type { EventRepository } from '../src/modules/events/domain/ports/event.repository';
import { EVENT_REPOSITORY } from '../src/modules/events/domain/ports/event.repository';
import type { EventPreparer } from '../src/modules/events/domain/ports/event-preparer';
import { EVENT_PREPARER } from '../src/modules/events/domain/ports/event-preparer';
import { EventsModule } from '../src/modules/events/events.module';
import { IssueOperationService } from '../src/modules/issuance/application/issue-operation.service';
import type { IssuanceRepository } from '../src/modules/issuance/domain/ports/issuance.repository';
import { ISSUANCE_REPOSITORY } from '../src/modules/issuance/domain/ports/issuance.repository';
import { NFSE_GATEWAY } from '../src/modules/issuance/domain/ports/nfse.gateway';
import { CERTIFICATE_PROVIDER } from '../src/shared/certificate/certificate.port';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { TransportError } from '../src/shared/sefin/mtls-client.port';

import {
  authorizedReply,
  crashBeforeNextSubmission,
  FakeCertificateProvider,
  FakeDpsPreparer,
  FakeNfseGateway,
  SimulatedCrash,
} from './support/fakes';
import { issuanceInput, testConfig } from './support/issuance-test-app';

const ACCESS_KEY = '4'.repeat(45) + 'ABCD3';
const CANCEL_INPUT: CancelInput = {
  reasonCode: '2',
  reason: 'The service was not provided',
};

class FakeEventPreparer implements EventPreparer {
  async prepare(): Promise<{ signedXml: string; sha256: string }> {
    const signedXml = `<pedRegEvento>synthetic</pedRegEvento>`;
    return {
      signedXml,
      sha256: createHash('sha256').update(signedXml).digest('hex'),
    };
  }
}

function eventReply(accessKey: string): EventGatewayResponse {
  const xml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infEvento Id="EVT${accessKey}101101001"><pedRegEvento><infPedReg><chNFSe>${accessKey}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc></e101101></infPedReg></pedRegEvento></infEvento></evento>`;
  return {
    status: 201,
    body: { eventoXmlGZipB64: gzipSync(Buffer.from(xml)).toString('base64') },
    malformed: false,
  };
}

class FakeEventGateway implements EventGateway {
  submissions = 0;
  reply: EventGatewayResponse = { status: 500, body: null, malformed: false };
  lookup: EventGatewayResponse = { status: 404, body: null, malformed: false };

  async register(): Promise<EventGatewayResponse> {
    this.submissions += 1;
    return this.reply;
  }

  async find(): Promise<EventGatewayResponse> {
    return this.lookup;
  }
}

describe('EventService with PostgreSQL', () => {
  let module: TestingModule;
  let connection: DatabaseConnection;
  let issuance: IssueOperationService;
  let service: EventService;
  let apiKeys: ApiKeyService;
  let invoiceGateway: FakeNfseGateway;
  let eventGateway: FakeEventGateway;
  let repository: EventRepository;
  let identity: KeyIdentity;
  let invoiceId: string;
  let config: AppConfig;
  let configuredIssuer: AppConfig['nfse']['issuer'];
  let certificates: FakeCertificateProvider;

  function cancelCommand(idempotencyKey: string) {
    return {
      operationId: invoiceId,
      identity,
      idempotencyKey,
      input: CANCEL_INPUT,
    };
  }

  beforeAll(async () => {
    config = testConfig();
    configuredIssuer = config.nfse.issuer;
    certificates = new FakeCertificateProvider();
    invoiceGateway = new FakeNfseGateway();
    eventGateway = new FakeEventGateway();
    module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(config), DatabaseModule, EventsModule],
    })
      .overrideProvider(NFSE_GATEWAY)
      .useValue(invoiceGateway)
      .overrideProvider(DPS_PREPARER)
      .useValue(new FakeDpsPreparer())
      .overrideProvider(CERTIFICATE_PROVIDER)
      .useValue(certificates)
      .overrideProvider(EVENT_GATEWAY)
      .useValue(eventGateway)
      .overrideProvider(EVENT_PREPARER)
      .useValue(new FakeEventPreparer())
      .compile();
    await module.init();
    connection = module.get(DatabaseConnection);
    issuance = module.get(IssueOperationService);
    service = module.get(EventService);
    repository = module.get<EventRepository>(EVENT_REPOSITORY);
    apiKeys = module.get(ApiKeyService);
  });

  afterAll(async () => {
    await module?.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    await connection.db.execute(
      sql`TRUNCATE nfse_events, nfse_resolutions, nfse_attempts, nfse_operations, nfse_dps_counters, nfse_dps_environment_counters, nfse_api_keys, nfse_contributors`,
    );
    config.nfse.issuer = configuredIssuer;
    certificates.available = true;
    certificates.generation = 0;
    invoiceGateway.submitReply = authorizedReply(ACCESS_KEY);
    eventGateway.submissions = 0;
    eventGateway.reply = { status: 500, body: null, malformed: false };
    eventGateway.lookup = { status: 404, body: null, malformed: false };
    const credentials = await apiKeys.provision({
      document: '12345678000195',
      profile: 'integration',
    });
    identity = await apiKeys.authenticate(credentials.apiKey);
    const invoice = await issuance.issue({
      input: issuanceInput(identity.contributorIds[0]),
      idempotencyKey: 'test-invoice',
      identity,
    });
    invoiceId = invoice.id;
  });

  it('imports a portal cancellation once without submitting any request', async () => {
    eventGateway.lookup = eventReply(ACCESS_KEY);
    const [first, second] = await Promise.all([
      service.syncCancellation(invoiceId, identity),
      service.syncCancellation(invoiceId, identity),
    ]);
    expect(second.id).toBe(first.id);
    expect(await repository.find(first.id)).toMatchObject({
      operationId: invoiceId,
      state: 'accepted',
      signedXml: null,
      attemptNumber: 0,
      eventXml: expect.stringContaining(ACCESS_KEY),
    });
    eventGateway.lookup = { status: 500, body: null, malformed: false };
    expect(await service.syncCancellation(invoiceId, identity)).toEqual(first);
    expect(eventGateway.submissions).toBe(0);
  });

  it('preserves the original event when a cancellation was uncertain', async () => {
    const pending = await service.cancel({
      operationId: invoiceId,
      identity,
      idempotencyKey: 'cancel-before-sync',
      input: CANCEL_INPUT,
    });
    eventGateway.lookup = eventReply(ACCESS_KEY);
    expect(await service.syncCancellation(invoiceId, identity)).toMatchObject({
      id: pending.id,
      state: 'accepted',
    });
    expect(eventGateway.submissions).toBe(1);
  });

  it('does not import missing or mismatched evidence', async () => {
    for (const reply of [eventGateway.lookup, eventReply('5'.repeat(50))]) {
      eventGateway.lookup = reply;
      await expect(
        service.syncCancellation(invoiceId, identity),
      ).rejects.toMatchObject({
        code: 'cancellation_unconfirmed',
      });
    }
    expect(await repository.findCancellation(invoiceId)).toBeNull();
    expect(eventGateway.submissions).toBe(0);
  });

  it('imports a cancellation found in a list of events', async () => {
    const direct = eventReply(ACCESS_KEY);
    eventGateway.lookup = { ...direct, body: { eventos: [direct.body] } };

    await expect(
      service.syncCancellation(invoiceId, identity),
    ).resolves.toMatchObject({ state: 'accepted' });
  });

  it('reports a sync that could not reach SEFIN as not ready', async () => {
    jest
      .spyOn(eventGateway, 'find')
      .mockRejectedValueOnce(new TransportError('timeout'));
    await expect(
      service.syncCancellation(invoiceId, identity),
    ).rejects.toMatchObject({ code: 'not_ready' });

    certificates.available = false;
    await expect(
      service.syncCancellation(invoiceId, identity),
    ).rejects.toMatchObject({ code: 'not_ready' });
    expect(await repository.findCancellation(invoiceId)).toBeNull();
  });

  it('propagates a storage failure during the sync', async () => {
    eventGateway.lookup = eventReply(ACCESS_KEY);
    jest
      .spyOn(repository, 'recordCancellation')
      .mockRejectedValueOnce(new Error('Synthetic storage failure'));

    await expect(service.syncCancellation(invoiceId, identity)).rejects.toThrow(
      'Synthetic storage failure',
    );
  });

  it('denies sync outside the caller contributor scope', async () => {
    await expect(
      service.syncCancellation(invoiceId, { ...identity, contributorIds: [] }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('resumes a cancellation that could not load the certificate', async () => {
    certificates.available = false;
    await expect(
      service.cancel(cancelCommand('cancel-without-certificate')),
    ).rejects.toMatchObject({ code: 'not_ready' });
    expect(eventGateway.submissions).toBe(0);

    certificates.available = true;
    eventGateway.reply = eventReply(ACCESS_KEY);
    const resumed = await service.cancel(
      cancelCommand('cancel-without-certificate'),
    );

    expect(resumed.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('blocks a cancellation signed with a replaced certificate until it is discarded', async () => {
    jest
      .spyOn(repository, 'claim')
      .mockRejectedValueOnce(new SimulatedCrash('Simulated crash'));
    await expect(
      service.cancel(cancelCommand('cancel-old-certificate')),
    ).rejects.toBeInstanceOf(SimulatedCrash);
    certificates.replaceCertificate();

    await expect(
      service.cancel(cancelCommand('cancel-old-certificate')),
    ).rejects.toMatchObject({ code: 'certificate_changed' });
    const blocked = await repository.findByIdempotency(
      identity.id,
      'cancel-old-certificate',
    );
    if (!blocked) throw new Error('Signed cancellation was not stored');
    await expect(
      service.discard({ id: blocked.id, identity, evidence: null }),
    ).rejects.toMatchObject({ code: 'not_authorized' });

    const operatorKey = await apiKeys.provision({
      document: '12345678000195',
      profile: 'operator',
    });
    const operator = await apiKeys.authenticate(operatorKey.apiKey);
    const discarded = await service.discard({
      id: blocked.id,
      identity: operator,
      evidence: null,
    });
    eventGateway.reply = eventReply(ACCESS_KEY);
    const renewed = await service.cancel(
      cancelCommand('cancel-new-certificate'),
    );

    expect(discarded).toMatchObject({
      state: 'discarded',
      discardReason: 'certificate_changed',
    });
    expect(renewed.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('discards an interrupted cancellation with evidence and allows another one', async () => {
    jest
      .spyOn(repository, 'claim')
      .mockRejectedValueOnce(new SimulatedCrash('Simulated crash'));
    await expect(
      service.cancel(cancelCommand('interrupted')),
    ).rejects.toBeInstanceOf(SimulatedCrash);
    const signed = await repository.findByIdempotency(
      identity.id,
      'interrupted',
    );
    if (!signed) throw new Error('Signed cancellation was not stored');
    const operatorKey = await apiKeys.provision({
      document: '12345678000195',
      profile: 'operator',
    });
    const operator = await apiKeys.authenticate(operatorKey.apiKey);
    const command = { id: signed.id, identity: operator };

    await expect(
      service.discard({ ...command, evidence: null }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    const discarded = await service.discard({
      ...command,
      evidence: 'Synthetic evidence of the interruption',
    });
    const resolutions = await connection.db.execute(
      sql`SELECT operation_id, event_id, outcome FROM nfse_resolutions`,
    );
    eventGateway.reply = eventReply(ACCESS_KEY);
    const renewed = await service.cancel(cancelCommand('requested-again'));

    expect(discarded).toMatchObject({
      state: 'discarded',
      discardReason: 'cancellation_discarded',
    });
    expect(resolutions.rows).toEqual([
      { operation_id: invoiceId, event_id: signed.id, outcome: 'discarded' },
    ]);
    expect(renewed.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('records a confirmed cancellation and returns the same event on retry', async () => {
    eventGateway.reply = eventReply(ACCESS_KEY);
    const command = {
      operationId: invoiceId,
      identity,
      idempotencyKey: 'cancel-once',
      input: CANCEL_INPUT,
    };
    const first = await service.cancel(command);
    const repeated = await service.cancel(command);
    expect(first.state).toBe('accepted');
    expect(repeated.id).toBe(first.id);
    expect(eventGateway.submissions).toBe(1);
  });

  it('keeps HTTP 500 uncertain and reconciles with a read-only lookup', async () => {
    const command = {
      operationId: invoiceId,
      identity,
      idempotencyKey: 'cancel-unknown',
      input: CANCEL_INPUT,
    };
    const first = await service.cancel(command);
    const repeated = await service.cancel(command);
    expect(first.state).toBe('uncertain');
    expect(repeated.state).toBe('uncertain');
    expect(eventGateway.submissions).toBe(1);
    eventGateway.lookup = eventReply(ACCESS_KEY);
    const reconciled = await service.reconcile(first.id, identity);
    expect(reconciled.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('rejects conflicting idempotency and a second cancellation for one invoice', async () => {
    await service.cancel({
      operationId: invoiceId,
      identity,
      idempotencyKey: 'cancel-first',
      input: CANCEL_INPUT,
    });
    await expect(
      service.cancel({
        operationId: invoiceId,
        identity,
        idempotencyKey: 'cancel-first',
        input: {
          reasonCode: '9',
          reason: 'Another explanation for cancellation',
        },
      }),
    ).rejects.toMatchObject({ code: 'idempotency_conflict' });
    await expect(
      service.cancel({
        operationId: invoiceId,
        identity,
        idempotencyKey: 'cancel-second',
        input: CANCEL_INPUT,
      }),
    ).rejects.toMatchObject({ code: 'operation_conflict' });
  });

  it('allows only one active submission claim under concurrent workers', async () => {
    const allocated = await repository.allocate({
      operationId: invoiceId,
      contributorId: identity.contributorIds[0],
      apiKeyId: identity.id,
      accessKey: ACCESS_KEY,
      idempotencyKey: 'race-claim',
      requestHash: 'f'.repeat(64),
    });
    await repository.saveSigned({
      eventId: allocated.id,
      signedXml: '<event>synthetic</event>',
      sha256: createHash('sha256')
        .update('<event>synthetic</event>')
        .digest('hex'),
      certificateDigest: (await certificates.load()).digest,
    });
    const claim = {
      eventId: allocated.id,
      leaseMs: 15000,
      configurationRevision: null,
    };
    const [first, second] = await Promise.all([
      repository.claim(claim),
      repository.claim(claim),
    ]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
  });

  it('does not transmit a cancellation after losing its lease', async () => {
    const claim = repository.claim.bind(repository);
    jest.spyOn(repository, 'claim').mockImplementationOnce(async (input) => {
      const claimed = await claim(input);
      await connection.db.execute(
        sql`UPDATE nfse_events SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = ${input.eventId}`,
      );
      return claimed;
    });

    const cancelled = await service.cancel(cancelCommand('lost-lease'));

    expect(cancelled.state).toBe('uncertain');
    expect(eventGateway.submissions).toBe(0);
  });

  it('renews the lease of a cancellation only once', async () => {
    let renewals: boolean[] = [];
    const renewLease = repository.renewLease.bind(repository);
    jest
      .spyOn(repository, 'renewLease')
      .mockImplementationOnce(async (renewal) => {
        renewals = await Promise.all([
          renewLease(renewal),
          renewLease(renewal),
        ]);
        return renewals.includes(true);
      });

    await service.cancel(cancelCommand('renew-once'));

    expect(renewals.sort()).toEqual([false, true]);
    expect(eventGateway.submissions).toBe(1);
  });

  it('does not expose a cancellation event to a different contributor', async () => {
    const result = await service.cancel({
      operationId: invoiceId,
      identity,
      idempotencyKey: 'cancel-private',
      input: CANCEL_INPUT,
    });
    const other = await apiKeys.provision({
      document: '11222333000181',
      profile: 'integration',
    });
    const anotherIdentity = await apiKeys.authenticate(other.apiKey);
    await expect(service.get(result.id, anotherIdentity)).rejects.toMatchObject(
      { code: 'not_found' },
    );
  });

  it('cancels a historical invoice after only the tax regime changed', async () => {
    if (!configuredIssuer) throw new Error('Test issuer is not configured');
    config.nfse.issuer = {
      ...configuredIssuer,
      simpleNationalOption: '1',
      simpleNationalTaxRegime: null,
    };
    eventGateway.reply = eventReply(ACCESS_KEY);

    const event = await service.cancel(cancelCommand('regime-changed'));

    expect(event.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('refuses to cancel when the configured issuer document changed', async () => {
    if (!configuredIssuer) throw new Error('Test issuer is not configured');
    config.nfse.issuer = {
      ...configuredIssuer,
      document: { type: 'cnpj', value: '98765432000198' },
    };

    await expect(
      service.cancel(cancelCommand('document-changed')),
    ).rejects.toMatchObject({ code: 'not_configured' });
    expect(eventGateway.submissions).toBe(0);
  });

  it('still reads and reconciles an event after the issuer document changed', async () => {
    const pending = await service.cancel(cancelCommand('before-change'));
    expect(pending.state).toBe('uncertain');
    if (!configuredIssuer) throw new Error('Test issuer is not configured');
    config.nfse.issuer = {
      ...configuredIssuer,
      document: { type: 'cnpj', value: '98765432000198' },
    };

    expect((await service.get(pending.id, identity)).state).toBe('uncertain');
    eventGateway.lookup = eventReply(ACCESS_KEY);
    expect((await service.reconcile(pending.id, identity)).state).toBe(
      'accepted',
    );
  });

  it('refuses to substitute an invoice that has a cancellation', async () => {
    eventGateway.reply = eventReply(ACCESS_KEY);
    expect((await service.cancel(cancelCommand('cancel-first'))).state).toBe(
      'accepted',
    );
    const submissionsBefore = invoiceGateway.submissions;

    await expect(
      issuance.substitute({
        originalOperationId: invoiceId,
        input: issuanceInput(identity.contributorIds[0]),
        idempotencyKey: 'substitute-cancelled',
        reasonCode: '99',
        reason: 'Correction of service details',
        identity,
      }),
    ).rejects.toMatchObject({ code: 'operation_conflict' });
    expect(invoiceGateway.submissions).toBe(submissionsBefore);
    const { rows } = await connection.db.execute(
      sql`SELECT id FROM nfse_operations WHERE replaces_operation_id = ${invoiceId}`,
    );
    expect(rows).toHaveLength(0);
  });

  it('refuses to cancel an invoice that has a pending or authorized substitution', async () => {
    invoiceGateway.submitReply = { status: 500, body: null, malformed: false };
    const replacement = await issuance.substitute({
      originalOperationId: invoiceId,
      input: issuanceInput(identity.contributorIds[0]),
      idempotencyKey: 'substitute-first',
      reasonCode: '99',
      reason: 'Correction of service details',
      identity,
    });
    expect(replacement.state).toBe('uncertain');

    await expect(
      service.cancel(cancelCommand('cancel-substituted')),
    ).rejects.toMatchObject({ code: 'operation_conflict' });
    expect(eventGateway.submissions).toBe(0);
  });

  it('allows cancelling after the substitution was rejected', async () => {
    invoiceGateway.submitReply = {
      status: 400,
      body: { erro: { codigo: 'E1235' } },
      malformed: false,
    };
    const replacement = await issuance.substitute({
      originalOperationId: invoiceId,
      input: issuanceInput(identity.contributorIds[0]),
      idempotencyKey: 'substitute-rejected',
      reasonCode: '99',
      reason: 'Correction of service details',
      identity,
    });
    expect(replacement.state).toBe('rejected');
    eventGateway.reply = eventReply(ACCESS_KEY);

    expect(
      (await service.cancel(cancelCommand('cancel-after-rejected'))).state,
    ).toBe('accepted');
  });

  it('discards a signed substitution when the original was cancelled in the portal', async () => {
    const substitution = {
      originalOperationId: invoiceId,
      input: issuanceInput(identity.contributorIds[0]),
      idempotencyKey: 'substitute-before-portal-cancel',
      reasonCode: '99' as const,
      reason: 'Correction of service details',
      identity,
    };
    crashBeforeNextSubmission(
      module.get<IssuanceRepository>(ISSUANCE_REPOSITORY),
    );
    await expect(issuance.substitute(substitution)).rejects.toBeInstanceOf(
      SimulatedCrash,
    );
    const submissionsBefore = invoiceGateway.submissions;

    eventGateway.lookup = eventReply(ACCESS_KEY);
    await service.syncCancellation(invoiceId, identity);

    const replacement = await issuance.substitute(substitution);
    expect(replacement.state).toBe('discarded');
    expect(invoiceGateway.submissions).toBe(submissionsBefore);
    expect((await issuance.substitute(substitution)).state).toBe('discarded');
  });

  it('syncs a cancellation of a production invoice while running in homologation', async () => {
    await connection.db.execute(
      sql`UPDATE nfse_operations SET environment = 'production' WHERE id = ${invoiceId}`,
    );
    eventGateway.lookup = eventReply(ACCESS_KEY);
    if (!configuredIssuer) throw new Error('Test issuer is not configured');
    config.nfse.issuer = {
      ...configuredIssuer,
      document: { type: 'cnpj', value: '98765432000198' },
    };

    const event = await service.syncCancellation(invoiceId, identity);

    expect(event.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(0);
  });

  it('accepts a cancellation in needs_attention when SEFIN confirms it', async () => {
    const pending = await service.cancel(cancelCommand('attention-event'));
    expect(pending.state).toBe('uncertain');
    await connection.db.execute(
      sql`UPDATE nfse_events SET state = 'needs_attention', reconciliation_count = 12 WHERE id = ${pending.id}`,
    );
    eventGateway.lookup = eventReply(ACCESS_KEY);

    const reconciled = await service.reconcile(pending.id, identity);

    expect(reconciled.state).toBe('accepted');
    expect(eventGateway.submissions).toBe(1);
  });

  it('counts only answered event lookups and respects the interval', async () => {
    const pending = await service.cancel(cancelCommand('event-interval'));
    await service.reconcile(pending.id, identity);
    await service.reconcile(pending.id, identity);

    const { rows } = await connection.db.execute(
      sql`SELECT reconciliation_count FROM nfse_events WHERE id = ${pending.id}`,
    );
    expect(rows[0]).toMatchObject({ reconciliation_count: 1 });
  });
});
