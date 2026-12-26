import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import type { AppConfig } from '@config/app-config';
import { ConfigModule } from '@config/config.module';
import { loadAppConfig } from '@config/env.validation';

import { CERTIFICATE_PROVIDER } from '@shared/certificate/certificate.port';
import { DatabaseConnection, DatabaseModule } from '@shared/db/database.module';

import {
  ApiKeyService,
  CREDENTIAL_PROFILE,
} from '@modules/access/application/api-key.service';
import type { KeyIdentity } from '@modules/access/domain/access.types';
import { DPS_PREPARER } from '@modules/dps/domain/ports/dps-preparer';
import { CertificateChangeService } from '@modules/issuance/application/certificate-change.service';
import { IssueOperationService } from '@modules/issuance/application/issue-operation.service';
import { OperationQueryService } from '@modules/issuance/application/operation-query.service';
import { ReconcileOperationService } from '@modules/issuance/application/reconcile-operation.service';
import { ResolveOperationService } from '@modules/issuance/application/resolve-operation.service';
import type { IssuanceInput } from '@modules/issuance/domain/issuance.types';
import type { IssuanceRepository } from '@modules/issuance/domain/ports/issuance.repository';
import { ISSUANCE_REPOSITORY } from '@modules/issuance/domain/ports/issuance.repository';
import { NFSE_GATEWAY } from '@modules/issuance/domain/ports/nfse.gateway';
import { IssuanceModule } from '@modules/issuance/issuance.module';

import {
  FakeCertificateProvider,
  FakeDpsPreparer,
  FakeNfseGateway,
} from './fakes';

export const TEST_CNPJ = '12345678000195';

export function testConfig(): AppConfig {
  return loadAppConfig({
    DATABASE_URL: process.env.DATABASE_URL,
    NFSE_API_KEY_SECRETS: JSON.stringify({ test: 't'.repeat(32) }),
    NFSE_ACTIVE_KEY_VERSION: 'test',
    NFSE_DPS_XSD_PATH: '/synthetic/nt004-restricted-20261124/DPS_v1.01.xsd',
    NFSE_HTTP_TIMEOUT_MS: '1000',
    NFSE_ISSUER_DOCUMENT: TEST_CNPJ,
    NFSE_ISSUER_MUNICIPALITY_CODE: '4205407',
    NFSE_ISSUER_SIMPLE_NATIONAL_OPTION: '3',
    NFSE_ISSUER_SPECIAL_REGIME: '0',
    NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME: '1',
  });
}

export interface IssuanceTestApp {
  module: TestingModule;
  issuer: IssueOperationService;
  query: OperationQueryService;
  reconciler: ReconcileOperationService;
  resolver: ResolveOperationService;
  certificateChanges: CertificateChangeService;
  repository: IssuanceRepository;
  connection: DatabaseConnection;
  gateway: FakeNfseGateway;
  certificates: FakeCertificateProvider;
}

export async function createIssuanceTestApp(): Promise<IssuanceTestApp> {
  const gateway = new FakeNfseGateway();
  const certificates = new FakeCertificateProvider();

  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(testConfig()),
      DatabaseModule,
      IssuanceModule,
    ],
  })
    .overrideProvider(NFSE_GATEWAY)
    .useValue(gateway)
    .overrideProvider(DPS_PREPARER)
    .useValue(new FakeDpsPreparer())
    .overrideProvider(CERTIFICATE_PROVIDER)
    .useValue(certificates)
    .compile();

  await module.init();

  return {
    module,
    issuer: module.get(IssueOperationService),
    query: module.get(OperationQueryService),
    reconciler: module.get(ReconcileOperationService),
    resolver: module.get(ResolveOperationService),
    certificateChanges: module.get(CertificateChangeService),
    repository: module.get<IssuanceRepository>(ISSUANCE_REPOSITORY),
    connection: module.get(DatabaseConnection),
    gateway,
    certificates,
  };
}

export async function resetDatabase(
  connection: DatabaseConnection,
): Promise<void> {
  await connection.db.execute(
    sql`TRUNCATE nfse_events, nfse_resolutions, nfse_attempts, nfse_operations, nfse_dps_counters, nfse_dps_environment_counters, nfse_api_keys, nfse_contributors`,
  );
}

export async function provisionIdentity(
  app: IssuanceTestApp,
  options: { isOperator: boolean } = { isOperator: false },
): Promise<KeyIdentity> {
  const apiKeys = app.module.get(ApiKeyService);
  const credential = await apiKeys.provision({
    document: TEST_CNPJ,
    profile: options.isOperator
      ? CREDENTIAL_PROFILE.OPERATOR
      : CREDENTIAL_PROFILE.INTEGRATION,
  });

  return apiKeys.authenticate(credential.apiKey);
}

export function issuanceInput(contributorId: string): IssuanceInput {
  return {
    contributorId,
    environment: 'restricted',
    municipalityCode: '4205407',
    contributor: {
      cnpj: TEST_CNPJ,
      simpleNationalOption: '3',
      specialRegime: '0',
      simpleNationalTaxRegime: '1',
    },
    series: '1',
    issuedAt: '2026-12-07T12:00:00-03:00',
    competenceDate: '2026-12-07',
    applicationVersion: 'test',
    service: {
      providedAtMunicipalityCode: '4205407',
      nationalTaxCode: '010101',
      description: 'Synthetic service',
    },
    values: {
      serviceAmount: '100.00',
      issTaxation: '1',
      issWithheld: '1',
      totalTaxPercentage: '6.00',
    },
  };
}

export async function expireLease(
  connection: DatabaseConnection,
  operationId: string,
): Promise<void> {
  await connection.db.execute(
    sql`UPDATE nfse_operations SET lease_expires_at = clock_timestamp() - interval '1 minute' WHERE id = ${operationId}`,
  );
}

export async function attemptCount(
  connection: DatabaseConnection,
  operationId: string,
): Promise<number> {
  const result = await connection.db.execute(
    sql`SELECT count(*)::int AS total FROM nfse_attempts WHERE operation_id = ${operationId}`,
  );
  const total: unknown = result.rows[0]?.total;

  return typeof total === 'number' ? total : 0;
}
