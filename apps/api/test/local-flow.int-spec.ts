import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import type { NfseEnvironment } from '../src/config/app-config';
import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import { AccessModule } from '../src/modules/access/access.module';
import { ApiKeyService } from '../src/modules/access/application/api-key.service';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { BackupModule } from '../src/modules/backup/backup.module';
import type {
  ConnectivityProber,
  ProbeResult,
} from '../src/modules/connectivity/domain/connectivity.types';
import { CONNECTIVITY_SERVICE } from '../src/modules/connectivity/domain/connectivity.types';
import { DPS_PREPARER } from '../src/modules/dps/domain/ports/dps-preparer';
import { EventService } from '../src/modules/events/application/event.service';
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
import { IssuanceRequestResolver } from '../src/modules/issuance/application/issuance-request.resolver';
import { IssueOperationService } from '../src/modules/issuance/application/issue-operation.service';
import { OperationQueryService } from '../src/modules/issuance/application/operation-query.service';
import { RequestIssuanceService } from '../src/modules/issuance/application/request-issuance.service';
import type {
  IssuanceRequest,
  OperationView,
} from '../src/modules/issuance/domain/issuance.types';
import type { IssuanceRepository } from '../src/modules/issuance/domain/ports/issuance.repository';
import { ISSUANCE_REPOSITORY } from '../src/modules/issuance/domain/ports/issuance.repository';
import { NFSE_GATEWAY } from '../src/modules/issuance/domain/ports/nfse.gateway';
import { IssuanceModule } from '../src/modules/issuance/issuance.module';
import { ServiceTemplateService } from '../src/modules/service-templates/application/service-template.service';
import { LocalCredentialsService } from '../src/modules/settings/application/local-credentials.service';
import { LocalSettingsService } from '../src/modules/settings/application/local-settings.service';
import { ProductionService } from '../src/modules/settings/application/production.service';
import type { EnvironmentChangeView } from '../src/modules/settings/domain/settings.types';
import { LocalSettingsModule } from '../src/modules/settings/settings.module';
import { hasPermission, PERMISSION } from '../src/shared/access/permissions';
import {
  CRL_FETCHER,
  CrlFetchError,
} from '../src/shared/certificate/crl-fetcher';
import type { RevocationAssessment } from '../src/shared/certificate/revocation';
import { REVOCATION_STATUS } from '../src/shared/certificate/revocation';
import type { RevocationMonitor } from '../src/shared/certificate/revocation-monitor';
import { REVOCATION_MONITOR } from '../src/shared/certificate/revocation-monitor';
import { ICP_TRUST_STORE } from '../src/shared/certificate/trust-store';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { PROCESS_RESTARTER } from '../src/shared/runtime/process-restarter';
import { generateLocalSecrets } from '../src/shared/secrets/local-secrets';
import type { RestoreRepository } from '../src/shared/settings/store/restore.repository';
import { RESTORE_REPOSITORY } from '../src/shared/settings/store/restore.repository';
import type { SettingsRepository } from '../src/shared/settings/store/settings.repository';
import { SETTINGS_REPOSITORY } from '../src/shared/settings/store/settings.repository';

import { clearApiKeys } from './support/databases';
import {
  authorizedReply,
  FakeDpsPreparer,
  FakeNfseGateway,
} from './support/fakes';
import { syntheticIcpCertificate } from './support/synthetic-certificate';

const ISSUER_CNPJ = '12345678000195';
const OTHER_CNPJ = '11222333000181';
const PFX_PASSWORD = 'synthetic-password';
const RESTRICTED_KEY = '4'.repeat(45) + '00001';
const PRODUCTION_KEY = '4'.repeat(45) + '00002';
const PANEL_CREDENTIAL = 'credential';
const DPS_NUMBER_DIGITS = 15;
const FIRST_DPS_NUMBER = '000000000000001';

const company = (document: string) => ({
  document,
  municipalityCode: '4205407',
  simpleNationalOption: '3',
  specialRegime: '0',
  simpleNationalTaxRegime: '1',
});

class GoodRevocation implements RevocationMonitor {
  track(): void {}

  assessment(): RevocationAssessment {
    return {
      status: REVOCATION_STATUS.GOOD,
      checkedAt: null,
      nextUpdate: null,
      lastFailure: null,
    };
  }

  async refreshNow(): Promise<RevocationAssessment | null> {
    return null;
  }
}

class AcceptingConnectivity implements ConnectivityProber {
  async probeSefin(
    _dpsId: string,
    environment: NfseEnvironment = 'restricted',
  ): Promise<ProbeResult> {
    return {
      service: 'sefin',
      environment,
      diagnostic: 'authenticated_response',
      certificateAccepted: true,
      issuanceAuthorized: false,
    };
  }

  async probeMunicipality(): Promise<ProbeResult> {
    throw new Error('Not used by the local flow');
  }
}

class AcceptingEventGateway implements EventGateway {
  async register(
    _target: unknown,
    accessKey: string,
  ): Promise<EventGatewayResponse> {
    const xml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infEvento Id="EVT${accessKey}101101001"><pedRegEvento><infPedReg><chNFSe>${accessKey}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc></e101101></infPedReg></pedRegEvento></infEvento></evento>`;
    return {
      status: 201,
      body: { eventoXmlGZipB64: gzipSync(Buffer.from(xml)).toString('base64') },
      malformed: false,
    };
  }

  async find(): Promise<EventGatewayResponse> {
    return { status: 404, body: null, malformed: false };
  }
}

class SyntheticEventPreparer implements EventPreparer {
  async prepare(): Promise<{ signedXml: string; sha256: string }> {
    const signedXml = '<pedRegEvento>synthetic</pedRegEvento>';
    return {
      signedXml,
      sha256: createHash('sha256').update(signedXml).digest('hex'),
    };
  }
}

const LOCK_POLL_MS = 20;
const MAX_LOCK_POLLS = 100;

async function waitForBlockedSessions(
  db: DatabaseConnection['db'],
  expected: number,
  attemptsLeft: number = MAX_LOCK_POLLS,
): Promise<void> {
  const waiting = await db.execute(
    sql`SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
  );
  if (waiting.rows.length >= expected) return;
  if (attemptsLeft === 0) throw new Error('No session is waiting for a lock');

  await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
  return waitForBlockedSessions(db, expected, attemptsLeft - 1);
}

let testingModule: TestingModule;
let workDirectory: string;
let gateway: FakeNfseGateway;
let pfxBase64: string;

function panelKey(): string {
  return readFileSync(
    join(workDirectory, 'panel', PANEL_CREDENTIAL),
    'utf8',
  ).trim();
}

function panelIdentity(): Promise<KeyIdentity> {
  return testingModule.get(ApiKeyService).authenticate(panelKey());
}

async function issue(
  identity: KeyIdentity,
  idempotencyKey: string,
  request: Omit<IssuanceRequest, 'applicationVersion'>,
) {
  const input = await testingModule
    .get(IssuanceRequestResolver)
    .resolve({ applicationVersion: 'nfse-api-0.1', ...request }, identity);
  return testingModule
    .get(IssueOperationService)
    .issue({ input, idempotencyKey, identity });
}

beforeAll(async () => {
  await clearApiKeys();
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-local-flow-'));
  const synthetic = syntheticIcpCertificate(ISSUER_CNPJ, PFX_PASSWORD);
  pfxBase64 = synthetic.pfxBase64;
  const config = loadAppConfig(
    {
      ME_NOTA_MODE: 'local',
      DATABASE_URL: process.env.DATABASE_URL,
      ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
      ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
      ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
    },
    generateLocalSecrets((size) => Buffer.alloc(size, 3)),
  );
  gateway = new FakeNfseGateway();

  testingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(config),
      DatabaseModule,
      AccessModule,
      LocalSettingsModule,
      IssuanceModule,
      EventsModule,
      BackupModule,
    ],
  })
    .overrideProvider(ICP_TRUST_STORE)
    .useValue({
      anchors: async () => ({ roots: [synthetic.root], intermediates: [] }),
    })
    .overrideProvider(CRL_FETCHER)
    .useValue({
      fetch: async () => {
        throw new CrlFetchError();
      },
    })
    .overrideProvider(REVOCATION_MONITOR)
    .useValue(new GoodRevocation())
    .overrideProvider(CONNECTIVITY_SERVICE)
    .useValue(new AcceptingConnectivity())
    .overrideProvider(NFSE_GATEWAY)
    .useValue(gateway)
    .overrideProvider(DPS_PREPARER)
    .useValue(new FakeDpsPreparer())
    .overrideProvider(EVENT_GATEWAY)
    .useValue(new AcceptingEventGateway())
    .overrideProvider(EVENT_PREPARER)
    .useValue(new SyntheticEventPreparer())
    .overrideProvider(PROCESS_RESTARTER)
    .useValue({ schedule: () => undefined })
    .compile();

  await testingModule
    .get(DatabaseConnection)
    .db.execute(
      sql`TRUNCATE nfse_settings, nfse_restores, nfse_service_templates, nfse_events, nfse_resolutions, nfse_attempts, nfse_operations, nfse_dps_counters, nfse_dps_environment_counters, nfse_contributors`,
    );
  await testingModule.init();
});

afterAll(async () => {
  await testingModule?.close();
  await clearApiKeys();
  rmSync(workDirectory, { recursive: true, force: true });
});

describe('Local installation, from empty to production', () => {
  let contributorId: string;
  let series: string;
  let templateId: string;

  it('starts empty, in homologation, with production blocked', async () => {
    const status = await testingModule.get(ProductionService).status();

    expect(status.settings).toMatchObject({
      mode: 'local',
      environment: 'restricted',
      issuer: null,
      certificate: null,
      dpsSeries: '1',
    });
    expect(status.productionChecklist.ready).toBe(false);
    expect(status.backup.lastManualBackupAt).toBeNull();
  });

  it('configures company, certificate and a service template', async () => {
    const settings = testingModule.get(LocalSettingsService);
    await settings.saveCompany(company(ISSUER_CNPJ));
    const view = await settings.saveCertificate({
      pfxBase64,
      password: PFX_PASSWORD,
    });
    const template = await testingModule.get(ServiceTemplateService).create({
      name: 'Consulting',
      nationalTaxCode: '010101',
      nbs: null,
      description: 'Software consulting',
      providedAtMunicipalityCode: null,
      issTaxation: '1',
      issWithheld: '1',
      totalTaxPercentage: '6.00',
      totalTaxIndicator: null,
      active: true,
    });

    expect(view.certificate?.subject).toContain('Synthetic Issuer');
    expect(view.contributorId).toEqual(expect.any(String));
    contributorId = view.contributorId ?? '';
    series = view.dpsSeries;
    templateId = template.id;
  });

  it('issues in homologation from the template', async () => {
    gateway.submitReply = authorizedReply(RESTRICTED_KEY);

    const issued = await issue(await panelIdentity(), 'flow-restricted', {
      contributorId,
      environment: 'restricted',
      series,
      issuedAt: '2026-12-20T10:00:00-03:00',
      competenceDate: '2026-12-01',
      serviceTemplateId: templateId,
      taker: { cnpj: OTHER_CNPJ, name: 'Synthetic taker' },
      values: { serviceAmount: '150.00' },
    });

    expect(issued).toMatchObject({
      state: 'authorized',
      environment: 'restricted',
      summary: { takerDocument: OTHER_CNPJ, serviceAmount: '150.00' },
    });
  });

  it('refuses a series other than the configured one', async () => {
    await expect(
      issue(await panelIdentity(), 'flow-other-series', {
        contributorId,
        environment: 'restricted',
        series: '9',
        issuedAt: '2026-12-20T10:30:00-03:00',
        competenceDate: '2026-12-01',
        serviceTemplateId: templateId,
        taker: { cnpj: OTHER_CNPJ, name: 'Synthetic taker' },
        values: { serviceAmount: '10.00' },
      }),
    ).rejects.toMatchObject({
      code: 'invalid_input',
      details: [expect.objectContaining({ code: 'series_not_configured' })],
    });
  });

  it('locks the CPF/CNPJ after the first operation', async () => {
    await expect(
      testingModule.get(LocalSettingsService).saveCompany(company(OTHER_CNPJ)),
    ).rejects.toMatchObject({ code: 'issuer_document_locked' });
  });

  it('enables production only after the SEFIN check and the typed CNPJ', async () => {
    const production = testingModule.get(ProductionService);
    const identity = await panelIdentity();

    await expect(
      production.changeEnvironment(identity, {
        environment: 'production',
        confirmDocument: ISSUER_CNPJ,
      }),
    ).rejects.toMatchObject({ code: 'production_not_ready' });

    const check = await production.checkCertificate('production');
    const enabled = await production.changeEnvironment(identity, {
      environment: 'production',
      confirmDocument: '12.345.678/0001-95',
    });

    expect(check.sefin).toMatchObject({
      environment: 'production',
      accepted: true,
    });
    expect(enabled.settings).toMatchObject({
      environment: 'production',
      production: { enabled: true },
    });
  });

  it('numbers production independently and cancels there', async () => {
    const identity = await panelIdentity();
    gateway.submitReply = authorizedReply(PRODUCTION_KEY);

    const issued = await issue(identity, 'flow-production', {
      contributorId,
      environment: 'production',
      series,
      issuedAt: '2026-12-20T11:00:00-03:00',
      competenceDate: '2026-12-01',
      serviceTemplateId: templateId,
      taker: { cnpj: OTHER_CNPJ, name: 'Synthetic taker' },
      values: { serviceAmount: '90.00' },
    });
    const query = testingModule.get(OperationQueryService);
    const all = await query.list(identity, {
      from: null,
      to: null,
      takerDocument: null,
      status: null,
      page: 1,
    });
    const numbers = all.items.map((item) => ({
      environment: item.environment,
      number: item.dpsId.slice(-DPS_NUMBER_DIGITS),
    }));

    expect(issued).toMatchObject({
      state: 'authorized',
      environment: 'production',
    });
    expect(numbers).toEqual(
      expect.arrayContaining([
        { environment: 'restricted', number: FIRST_DPS_NUMBER },
        { environment: 'production', number: FIRST_DPS_NUMBER },
      ]),
    );

    const cancelled = await testingModule.get(EventService).cancel({
      operationId: issued.id,
      identity,
      idempotencyKey: 'flow-cancel',
      input: { reasonCode: '2', reason: 'The service was not provided' },
    });
    const listed = await query.list(identity, {
      from: null,
      to: null,
      takerDocument: null,
      status: 'cancelled',
      page: 1,
    });

    expect(cancelled.state).toBe('accepted');
    expect(listed.items).toEqual([
      expect.objectContaining({ id: issued.id, status: 'cancelled' }),
    ]);
  });

  it('never signs a production cancellation after going back to homologation', async () => {
    const identity = await panelIdentity();
    gateway.submitReply = authorizedReply('4'.repeat(45) + '00003');
    const issued = await issue(identity, 'flow-production-2', {
      contributorId,
      environment: 'production',
      series,
      issuedAt: '2026-12-20T12:00:00-03:00',
      competenceDate: '2026-12-01',
      serviceTemplateId: templateId,
      taker: { cnpj: OTHER_CNPJ, name: 'Synthetic taker' },
      values: { serviceAmount: '20.00' },
    });
    await testingModule
      .get(ProductionService)
      .changeEnvironment(identity, { environment: 'restricted' });

    await expect(
      testingModule.get(EventService).cancel({
        operationId: issued.id,
        identity,
        idempotencyKey: 'flow-cancel-2',
        input: { reasonCode: '1', reason: 'Issued by mistake in this test' },
      }),
    ).rejects.toMatchObject({ code: expect.any(String) });
    const view = await testingModule
      .get(OperationQueryService)
      .get(issued.id, identity);

    expect(issued.state).toBe('authorized');
    expect(view.cancellation).toBeNull();
  });

  it('keeps integration keys away from configuration', async () => {
    const created = await testingModule
      .get(LocalCredentialsService)
      .create('integration');
    const identity = await testingModule
      .get(ApiKeyService)
      .authenticate(created.apiKey);

    expect(hasPermission(identity, PERMISSION.CONFIGURE_COMPANY)).toBe(false);
    expect(hasPermission(identity, PERMISSION.ENABLE_PRODUCTION)).toBe(false);
    expect(hasPermission(identity, PERMISSION.ISSUE)).toBe(true);
    expect(identity.contributorIds).toEqual([contributorId]);
  });

  it('rotates the panel credential at once and returns to homologation freely', async () => {
    const previous = panelKey();
    const identityBefore = await panelIdentity();

    await testingModule.get(LocalCredentialsService).rotatePanelCredential();
    const identityAfter = await panelIdentity();
    const back = await testingModule
      .get(ProductionService)
      .changeEnvironment(identityAfter, { environment: 'restricted' });

    await expect(
      testingModule.get(ApiKeyService).authenticate(previous),
    ).rejects.toMatchObject({ code: 'invalid_api_key' });
    expect(panelKey()).not.toBe(previous);
    expect(identityAfter.id).toBe(identityBefore.id);
    expect(back.settings).toMatchObject({
      environment: 'restricted',
      production: { enabled: false },
    });
  });

  describe('when the settings change between signing and transmitting', () => {
    let sequence = 0;
    let identity: KeyIdentity;

    beforeEach(async () => {
      identity = await panelIdentity();
      sequence += 1;
      gateway.submitReply = authorizedReply(accessKey());
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function accessKey(): string {
      return `${'6'.repeat(45)}${String(sequence).padStart(5, '0')}`;
    }

    function request(
      environment: NfseEnvironment,
      overrides: { series?: string } = {},
    ) {
      return {
        contributorId,
        environment,
        series,
        issuedAt: '2026-12-20T15:00:00-03:00',
        competenceDate: '2026-12-01',
        serviceTemplateId: templateId,
        taker: { cnpj: OTHER_CNPJ, name: 'Synthetic taker' },
        values: { serviceAmount: '35.00' },
        ...overrides,
      };
    }

    async function useProduction(): Promise<void> {
      const production = testingModule.get(ProductionService);
      await production.checkCertificate('production');
      await production.changeEnvironment(identity, {
        environment: 'production',
        confirmDocument: ISSUER_CNPJ,
      });
    }

    function beforeClaim(change: () => Promise<unknown>): void {
      const operations =
        testingModule.get<IssuanceRepository>(ISSUANCE_REPOSITORY);
      const claim = operations.claim.bind(operations);
      jest.spyOn(operations, 'claim').mockImplementationOnce(async (input) => {
        await change();
        return claim(input);
      });
    }

    const changedDuringIssue = {
      code: 'not_ready',
      details: [expect.objectContaining({ code: 'configuration_changed' })],
    };

    function beforeAllocate(change: () => Promise<unknown>): void {
      const operations =
        testingModule.get<IssuanceRepository>(ISSUANCE_REPOSITORY);
      const allocate = operations.allocate.bind(operations);
      jest
        .spyOn(operations, 'allocate')
        .mockImplementationOnce(async (input) => {
          await change();
          return allocate(input);
        });
    }

    async function numbering(): Promise<unknown[]> {
      const counters = await testingModule
        .get(DatabaseConnection)
        .db.execute(
          sql`SELECT series, next_number FROM nfse_dps_environment_counters ORDER BY environment, series`,
        );
      return counters.rows;
    }

    it('refuses the previous series without consuming a number', async () => {
      const repository =
        testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
      const before = await numbering();
      const submissions = gateway.submissions;
      beforeAllocate(() => repository.saveDpsSeries('77'));
      try {
        await expect(
          issue(identity, 'series-changed', request('restricted')),
        ).rejects.toMatchObject({
          code: 'invalid_input',
          details: [expect.objectContaining({ code: 'series_not_configured' })],
        });
        expect(await numbering()).toEqual(before);
        expect(gateway.submissions).toBe(submissions);
      } finally {
        await repository.saveDpsSeries(series);
      }
    });

    it('returns an operation numbered by a simultaneous request', async () => {
      const repository =
        testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
      let first: OperationView | null = null;
      beforeAllocate(async () => {
        first = await issue(identity, 'series-kept', request('restricted'));
        await repository.saveDpsSeries('77');
      });
      try {
        const second = await issue(
          identity,
          'series-kept',
          request('restricted'),
        );
        expect(second).toEqual(first);
      } finally {
        await repository.saveDpsSeries(series);
      }
    });

    it('stops an invoice when production is turned off', async () => {
      await useProduction();
      beforeClaim(() =>
        testingModule
          .get(ProductionService)
          .changeEnvironment(identity, { environment: 'restricted' }),
      );
      const before = gateway.submissions;

      await expect(
        issue(identity, 'revision-production', request('production')),
      ).rejects.toMatchObject(changedDuringIssue);
      const [signed] = (
        await testingModule
          .get(DatabaseConnection)
          .db.execute(
            sql`SELECT state, attempt_number, signed_xml FROM nfse_operations WHERE client_idempotency_key = 'revision-production'`,
          )
      ).rows;
      expect(signed).toMatchObject({ state: 'signed', attempt_number: 0 });
      expect(gateway.submissions).toBe(before);

      await useProduction();
      const resumed = await issue(
        identity,
        'revision-production',
        request('production'),
      );
      const [transmitted] = (
        await testingModule
          .get(DatabaseConnection)
          .db.execute(
            sql`SELECT signed_xml FROM nfse_operations WHERE id = ${resumed.id}`,
          )
      ).rows;
      expect(resumed.state).toBe('authorized');
      expect(transmitted?.signed_xml).toBe(signed?.signed_xml);
      expect(gateway.submissions).toBe(before + 1);
    });

    it('stops a substitution when production is turned off', async () => {
      await useProduction();
      const original = await issue(
        identity,
        'revision-original',
        request('production'),
      );
      const input = await testingModule
        .get(IssuanceRequestResolver)
        .resolve(
          { applicationVersion: 'nfse-api-0.1', ...request('production') },
          identity,
        );
      beforeClaim(() =>
        testingModule
          .get(ProductionService)
          .changeEnvironment(identity, { environment: 'restricted' }),
      );
      const before = gateway.submissions;

      await expect(
        testingModule.get(IssueOperationService).substitute({
          originalOperationId: original.id,
          input,
          idempotencyKey: 'revision-substitution',
          reasonCode: '99',
          reason: 'Correction of the service details',
          identity,
        }),
      ).rejects.toMatchObject(changedDuringIssue);
      expect(gateway.submissions).toBe(before);
    });

    it('stops a cancellation when production is turned off', async () => {
      await useProduction();
      const issued = await issue(
        identity,
        'revision-cancelled',
        request('production'),
      );
      const events = testingModule.get<EventRepository>(EVENT_REPOSITORY);
      const register = jest.spyOn(
        testingModule.get<EventGateway>(EVENT_GATEWAY),
        'register',
      );
      const claim = events.claim.bind(events);
      jest.spyOn(events, 'claim').mockImplementationOnce(async (input) => {
        await testingModule
          .get(ProductionService)
          .changeEnvironment(identity, { environment: 'restricted' });
        return claim(input);
      });

      await expect(
        testingModule.get(EventService).cancel({
          operationId: issued.id,
          identity,
          idempotencyKey: 'revision-cancel',
          input: { reasonCode: '2', reason: 'The service was not provided' },
        }),
      ).rejects.toMatchObject(changedDuringIssue);
      expect(register).not.toHaveBeenCalled();
    });

    it('stops an invoice when the certificate or the company changes', async () => {
      const settings = testingModule.get(LocalSettingsService);
      const before = gateway.submissions;

      beforeClaim(() =>
        settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD }),
      );
      await expect(
        issue(identity, 'revision-certificate', request('restricted')),
      ).rejects.toMatchObject(changedDuringIssue);

      beforeClaim(async () => {
        const repository =
          testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
        const { issuer } = await repository.read();
        if (!issuer) throw new Error('The issuer is missing');
        await repository.saveIssuer({ issuer, clearCertificate: false });
      });
      await expect(
        issue(identity, 'revision-company', request('restricted')),
      ).rejects.toMatchObject(changedDuringIssue);

      expect(gateway.submissions).toBe(before);
    });

    it('transmits a signed invoice after a backup, a revocation refresh or a new series', async () => {
      const repository =
        testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
      beforeClaim(async () => {
        await repository.recordManualBackup(new Date());
        await repository.saveRevocationState(null);
        await repository.saveDpsSeries('77');
      });

      const issued = await issue(
        identity,
        'revision-series',
        request('restricted'),
      );
      await expect(
        issue(identity, 'revision-old-series', request('restricted')),
      ).rejects.toMatchObject({ code: 'invalid_input' });
      sequence += 1;
      gateway.submitReply = authorizedReply(accessKey());
      const next = await issue(
        identity,
        'revision-new-series',
        request('restricted', { series: '77' }),
      );
      await repository.saveDpsSeries(series);

      expect(issued.state).toBe('authorized');
      expect(next.state).toBe('authorized');
    });

    it('recovers a lost answer after the template and the environment changed', async () => {
      const templates = testingModule.get(ServiceTemplateService);
      const template = await templates.create({
        name: 'Temporary consulting',
        nationalTaxCode: '010101',
        nbs: null,
        description: 'Temporary consulting',
        providedAtMunicipalityCode: null,
        issTaxation: '1',
        issWithheld: '1',
        totalTaxPercentage: '6.00',
        totalTaxIndicator: null,
        active: true,
      });
      const send = () =>
        testingModule.get(RequestIssuanceService).issue({
          request: {
            applicationVersion: 'nfse-api-0.1',
            ...request('restricted'),
            serviceTemplateId: template.id,
            serviceTemplateUpdatedAt: template.updatedAt,
          },
          idempotencyKey: 'lost-answer',
          identity,
        });
      const first = await send();
      const before = gateway.submissions;

      await templates.deactivate(template.id);
      const withoutTemplate = await send();
      await useProduction();
      const inProduction = await send();
      await testingModule
        .get(ProductionService)
        .changeEnvironment(identity, { environment: 'restricted' });

      expect(withoutTemplate).toMatchObject({
        id: first.id,
        state: 'authorized',
      });
      expect(inProduction.id).toBe(first.id);
      expect(gateway.submissions).toBe(before);
    });

    it('counts the transmissions already authorized when production is turned off', async () => {
      await useProduction();
      const { db } = testingModule.get(DatabaseConnection);
      const invoice = await issue(
        identity,
        'revision-count',
        request('production'),
      );
      const cancelled = await testingModule.get(EventService).cancel({
        operationId: invoice.id,
        identity,
        idempotencyKey: 'revision-count-cancel',
        input: { reasonCode: '2', reason: 'The service was not provided' },
      });
      const running = sql`state = 'submitting', lease_expires_at = clock_timestamp() + interval '1 minute'`;
      await db.execute(
        sql`UPDATE nfse_events SET ${running} WHERE id = ${cancelled.id}`,
      );
      await db.execute(
        sql`UPDATE nfse_operations SET ${running} WHERE client_idempotency_key IN ('revision-original', 'revision-series')`,
      );
      await db.execute(
        sql`UPDATE nfse_operations SET state = 'submitting', lease_expires_at = clock_timestamp() - interval '1 second' WHERE client_idempotency_key = 'flow-production-2'`,
      );

      // The claim holds the settings row while it waits for the invoice row.
      await db.execute(
        sql`UPDATE nfse_operations SET state = 'signed' WHERE id = ${invoice.id}`,
      );
      const { configurationRevision } = await testingModule
        .get<SettingsRepository>(SETTINGS_REPOSITORY)
        .read();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let markLocked: () => void = () => undefined;
      const locked = new Promise<void>((resolve) => {
        markLocked = resolve;
      });
      const blocker = db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT 1 FROM nfse_operations WHERE id = ${invoice.id} FOR UPDATE`,
        );
        markLocked();
        await held;
      });
      await locked;
      const claim = testingModule
        .get<IssuanceRepository>(ISSUANCE_REPOSITORY)
        .claim({
          operationId: invoice.id,
          apiKeyId: identity.id,
          leaseMs: 60_000,
          configurationRevision,
        });
      let change: Promise<EnvironmentChangeView>;
      try {
        await waitForBlockedSessions(db, 1);
        change = testingModule
          .get(ProductionService)
          .changeEnvironment(identity, { environment: 'restricted' });
        await waitForBlockedSessions(db, 2);
      } finally {
        release();
        await blocker;
      }

      await expect(claim).resolves.not.toBeNull();
      expect((await change).pendingTransmissions).toEqual({
        issuances: 2,
        events: 1,
      });
    });

    it('renews the revision when an installation is restored or recovered', async () => {
      const repository =
        testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
      const restores = testingModule.get<RestoreRepository>(RESTORE_REPOSITORY);
      const initial = (await repository.read()).configurationRevision;

      await restores.renewConfigurationRevision();
      const recovered = (await repository.read()).configurationRevision;
      await restores.resetSettingsAfterRestore();
      const restored = (await repository.read()).configurationRevision;

      expect(new Set([initial, recovered, restored]).size).toBe(3);
    });
  });
});
