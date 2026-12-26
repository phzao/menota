import type { X509Certificate } from 'node:crypto';
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import type { NfseEnvironment } from '../src/config/app-config';
import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import type {
  ConnectivityProber,
  ProbeResult,
} from '../src/modules/connectivity/domain/connectivity.types';
import { CONNECTIVITY_SERVICE } from '../src/modules/connectivity/domain/connectivity.types';
import { LocalCredentialsService } from '../src/modules/settings/application/local-credentials.service';
import { LocalSettingsService } from '../src/modules/settings/application/local-settings.service';
import { ProductionService } from '../src/modules/settings/application/production.service';
import { LocalSettingsModule } from '../src/modules/settings/settings.module';
import { PERMISSION } from '../src/shared/access/permissions';
import type { CertificateSource } from '../src/shared/certificate/certificate-source';
import { CERTIFICATE_SOURCE } from '../src/shared/certificate/certificate-source';
import {
  CRL_FETCHER,
  CrlFetchError,
} from '../src/shared/certificate/crl-fetcher';
import type {
  RevocationAssessment,
  RevocationStatus,
} from '../src/shared/certificate/revocation';
import { REVOCATION_STATUS } from '../src/shared/certificate/revocation';
import type { RevocationMonitor } from '../src/shared/certificate/revocation-monitor';
import { REVOCATION_MONITOR } from '../src/shared/certificate/revocation-monitor';
import { ICP_TRUST_STORE } from '../src/shared/certificate/trust-store';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { generateLocalSecrets } from '../src/shared/secrets/local-secrets';
import type { SecretFileStore } from '../src/shared/secrets/secret-file.store';
import { SECRET_FILE_STORE } from '../src/shared/secrets/secret-file.store';
import type { NfseSettingsProvider } from '../src/shared/settings/nfse-settings.port';
import { NFSE_SETTINGS } from '../src/shared/settings/nfse-settings.port';
import type { SettingsRepository } from '../src/shared/settings/store/settings.repository';
import { SETTINGS_REPOSITORY } from '../src/shared/settings/store/settings.repository';

import { clearApiKeys } from './support/databases';
import { syntheticIcpCertificate } from './support/synthetic-certificate';

const ISSUER_CNPJ = '12345678000195';
const OTHER_CNPJ = '11222333000181';
const PFX_PASSWORD = 'synthetic-password';
const OWNER_ONLY = 0o600;
const PERMISSION_BITS = 0o777;

const company = (document: string) => ({
  document,
  municipalityCode: '4205407',
  simpleNationalOption: '1',
  specialRegime: '0',
});

let workDirectory: string;
let rootCertificate: X509Certificate;
let pfxBase64: string;
let testingModule: TestingModule;
let settings: LocalSettingsService;
let connection: DatabaseConnection;
let production: ProductionService;
let credentials: LocalCredentialsService;

class FakeRevocation implements RevocationMonitor {
  status: RevocationStatus = REVOCATION_STATUS.GOOD;

  track(): void {}

  assessment(): RevocationAssessment {
    return {
      status: this.status,
      checkedAt: null,
      nextUpdate: null,
      lastFailure: null,
    };
  }

  async refreshNow(): Promise<RevocationAssessment | null> {
    return null;
  }
}

class FakeConnectivity implements ConnectivityProber {
  accepted = true;

  async probeSefin(
    _dpsId: string,
    environment: NfseEnvironment = 'restricted',
  ): Promise<ProbeResult> {
    return {
      service: 'sefin',
      environment,
      diagnostic: this.accepted ? 'authenticated_response' : 'access_denied',
      certificateAccepted: this.accepted,
      issuanceAuthorized: false,
    };
  }

  async probeMunicipality(): Promise<ProbeResult> {
    throw new Error('Not used by local settings tests');
  }
}

const revocation = new FakeRevocation();
const connectivity = new FakeConnectivity();

const admin = (permissions = Object.values(PERMISSION)): KeyIdentity => ({
  id: '00000000-0000-4000-8000-000000000001',
  contributorIds: [],
  permissions,
});

beforeAll(async () => {
  await clearApiKeys();
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-local-settings-'));
  const synthetic = syntheticIcpCertificate(ISSUER_CNPJ, PFX_PASSWORD);
  pfxBase64 = synthetic.pfxBase64;
  rootCertificate = synthetic.root;
  const config = loadAppConfig(
    {
      ME_NOTA_MODE: 'local',
      DATABASE_URL: process.env.DATABASE_URL,
      ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
      ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
      ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
    },
    generateLocalSecrets((size) => Buffer.alloc(size, 9)),
  );

  testingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(config),
      DatabaseModule,
      LocalSettingsModule,
    ],
  })
    .overrideProvider(ICP_TRUST_STORE)
    .useValue({
      anchors: async () => ({ roots: [rootCertificate], intermediates: [] }),
    })
    .overrideProvider(REVOCATION_MONITOR)
    .useValue(revocation)
    .overrideProvider(CONNECTIVITY_SERVICE)
    .useValue(connectivity)
    .overrideProvider(CRL_FETCHER)
    .useValue({
      fetch: async () => {
        throw new CrlFetchError();
      },
    })
    .compile();
  await testingModule.init();

  settings = testingModule.get(LocalSettingsService);
  production = testingModule.get(ProductionService);
  credentials = testingModule.get(LocalCredentialsService);
  connection = testingModule.get(DatabaseConnection);
});

afterAll(async () => {
  await testingModule?.close();
  await clearApiKeys();
  rmSync(workDirectory, { recursive: true, force: true });
});

beforeEach(async () => {
  await connection.db.execute(
    sql`TRUNCATE nfse_settings, nfse_restores, nfse_events, nfse_operations, nfse_contributors, nfse_api_keys`,
  );
  revocation.status = REVOCATION_STATUS.GOOD;
  connectivity.accepted = true;
});

describe('Local issuer settings', () => {
  it('saves the company and picks the XSD of the environment', async () => {
    const view = await settings.saveCompany(company(ISSUER_CNPJ));
    const configuration = await testingModule
      .get<NfseSettingsProvider>(NFSE_SETTINGS)
      .configuration();

    expect(view).toMatchObject({
      mode: 'local',
      editable: true,
      environment: 'restricted',
      issuer: { document: { type: 'cnpj', value: ISSUER_CNPJ } },
      issuerDocumentLocked: false,
    });
    expect(configuration.dpsSchemaPath).toMatch(
      /nt004-restricted-20261208\/DPS_v1\.02\.xsd$/,
    );
  });

  it('rejects an incomplete company with the reason', async () => {
    await expect(
      settings.saveCompany({ ...company(ISSUER_CNPJ), municipalityCode: '1' }),
    ).rejects.toMatchObject({ code: 'invalid_issuer_profile' });
  });

  it('stores the certificate in the secrets volume and seals its password', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));

    const view = await settings.saveCertificate({
      pfxBase64,
      password: PFX_PASSWORD,
    });

    const stored = await connection.db.execute<{
      file: string;
      sealed: string;
    }>(
      sql`SELECT certificate_file AS file, certificate_password_sealed AS sealed FROM nfse_settings`,
    );
    const file = join(secretsDirectory(), String(stored.rows[0]?.file));
    const credential = await testingModule
      .get<NfseSettingsProvider>(NFSE_SETTINGS)
      .credential();
    expect(view.certificate?.subject).toContain('Synthetic Issuer');
    expect(statSync(file).mode & PERMISSION_BITS).toBe(OWNER_ONLY);
    expect(stored.rows[0]?.sealed).not.toContain(PFX_PASSWORD);
    expect(credential.digest).toBe(view.certificate?.digest);
  });

  it('refuses a certificate with the wrong password or of another CNPJ', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));
    await expect(
      settings.saveCertificate({ pfxBase64, password: 'wrong' }),
    ).rejects.toMatchObject({
      code: 'certificate_rejected',
      details: [expect.objectContaining({ code: 'certificate_invalid' })],
    });

    await settings.saveCompany(company(OTHER_CNPJ));
    await expect(
      settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ code: 'certificate_holder_unverified' }),
      ],
    });
  });

  it('clears the certificate when the CPF/CNPJ changes before any operation', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));
    await settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD });

    const view = await settings.saveCompany(company(OTHER_CNPJ));

    expect(view.certificate).toBeNull();
    expect(view.issuer?.document.value).toBe(OTHER_CNPJ);
  });

  it('locks the CPF/CNPJ after the first fiscal operation', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));
    await connection.db.execute(
      sql`INSERT INTO nfse_operations (contributor_id, api_key_id, client_idempotency_key, request_sha256, series, dps_number, dps_id, layout, environment, state, attempt_number, reconciliation_count)
          SELECT id, gen_random_uuid(), 'lock', 'hash', '1', '1', 'DPS-lock', 'layout', 'restricted', 'allocated', 0, 0 FROM nfse_contributors LIMIT 1`,
    );

    await expect(
      settings.saveCompany(company(OTHER_CNPJ)),
    ).rejects.toMatchObject({ code: 'issuer_document_locked' });
    const kept = await settings.saveCompany({
      ...company(ISSUER_CNPJ),
      municipalRegistration: '123',
    });
    expect(kept).toMatchObject({
      issuerDocumentLocked: true,
      issuer: { municipalRegistration: '123' },
    });
  });
});

function secretsDirectory(): string {
  return join(workDirectory, 'secrets');
}

function certificateFiles(): string[] {
  return readdirSync(secretsDirectory()).filter((name) =>
    name.endsWith('.pfx'),
  );
}

describe('Certificate replacement', () => {
  function repository(): SettingsRepository {
    return testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
  }

  function loadCredential() {
    return testingModule.get<NfseSettingsProvider>(NFSE_SETTINGS).credential();
  }

  async function currentFile(): Promise<string> {
    return (await repository().read()).certificate?.file ?? '';
  }

  function replace() {
    return settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD });
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes a new file and removes the previous one', async () => {
    await configuredIssuer();
    const previous = await currentFile();

    await replace();
    const current = await currentFile();

    expect(current).not.toBe(previous);
    expect(certificateFiles()).toEqual([current]);
  });

  it('keeps reading the file name of earlier versions until it is replaced', async () => {
    await configuredIssuer();
    writeFileSync(
      join(secretsDirectory(), 'certificate.pfx'),
      Buffer.from(pfxBase64, 'base64'),
    );
    await connection.db.execute(
      sql`UPDATE nfse_settings SET certificate_file = 'certificate.pfx'`,
    );

    await expect(loadCredential()).resolves.toBeDefined();
    await replace();

    expect(certificateFiles()).toEqual([await currentFile()]);
  });

  it('keeps the previous certificate when the reference is not saved', async () => {
    await configuredIssuer();
    const previous = await currentFile();
    jest
      .spyOn(repository(), 'saveCertificate')
      .mockRejectedValueOnce(new Error('Synthetic failure'));

    await expect(replace()).rejects.toThrow('Synthetic failure');

    expect(await currentFile()).toBe(previous);
    await expect(loadCredential()).resolves.toBeDefined();
    await replace();
    expect(certificateFiles()).toEqual([await currentFile()]);
  });

  it('keeps the new certificate when the old file cannot be removed', async () => {
    await configuredIssuer();
    const files = testingModule.get<SecretFileStore>(SECRET_FILE_STORE);
    jest
      .spyOn(files, 'remove')
      .mockRejectedValueOnce(new Error('Synthetic failure'));

    await expect(replace()).resolves.toBeDefined();
    await expect(loadCredential()).resolves.toBeDefined();
  });

  it('reads the reference again when a replacement removed the file', async () => {
    await configuredIssuer();
    const stale = await repository().read();
    await replace();
    jest.spyOn(repository(), 'read').mockResolvedValueOnce(stale);

    await expect(
      testingModule.get<CertificateSource>(CERTIFICATE_SOURCE).load(),
    ).resolves.toMatchObject({ password: PFX_PASSWORD });
  });
});

async function configuredIssuer(): Promise<void> {
  await settings.saveCompany(company(ISSUER_CNPJ));
  await settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD });
}

describe('Production activation', () => {
  it('lists what is missing before the production SEFIN check', async () => {
    await configuredIssuer();

    const status = await production.status();

    expect(status.productionChecklist).toMatchObject({
      ready: false,
      missing: ['production_sefin_confirmed'],
    });
    await expect(
      production.changeEnvironment(admin(), {
        environment: 'production',
        confirmDocument: ISSUER_CNPJ,
      }),
    ).rejects.toMatchObject({
      code: 'production_not_ready',
      details: [
        expect.objectContaining({ code: 'production_sefin_confirmed' }),
      ],
    });
  });

  it('enables production after the check and the typed CNPJ', async () => {
    await configuredIssuer();
    const check = await production.checkCertificate('production');
    expect(check.sefin).toMatchObject({
      environment: 'production',
      accepted: true,
    });

    await expect(
      production.changeEnvironment(admin(), {
        environment: 'production',
        confirmDocument: OTHER_CNPJ,
      }),
    ).rejects.toMatchObject({ code: 'production_confirmation_mismatch' });

    const status = await production.changeEnvironment(admin(), {
      environment: 'production',
      confirmDocument: '12.345.678/0001-95',
    });
    const stored = await connection.db.execute<{ enabled_by: string }>(
      sql`SELECT production_enabled_by AS enabled_by FROM nfse_settings`,
    );
    const configuration = await testingModule
      .get<NfseSettingsProvider>(NFSE_SETTINGS)
      .configuration();

    expect(status.settings).toMatchObject({
      environment: 'production',
      production: { enabled: true },
    });
    expect(stored.rows[0]?.enabled_by).toBe(admin().id);
    expect(configuration.productionIssuanceEnabled).toBe(true);
  });

  it('does not record a refused or restricted SEFIN check', async () => {
    await configuredIssuer();
    connectivity.accepted = false;
    await production.checkCertificate('production');
    connectivity.accepted = true;
    await production.checkCertificate('restricted');

    const status = await production.status();

    expect(status.productionChecklist.missing).toContain(
      'production_sefin_confirmed',
    );
  });

  it('needs the enable_production permission', async () => {
    await configuredIssuer();
    await production.checkCertificate('production');

    await expect(
      production.changeEnvironment(admin([PERMISSION.CONFIGURE_COMPANY]), {
        environment: 'production',
        confirmDocument: ISSUER_CNPJ,
      }),
    ).rejects.toMatchObject({ code: 'missing_permission' });
  });

  it('refuses a certificate that is not confirmed as unrevoked', async () => {
    await configuredIssuer();
    await production.checkCertificate('production');
    revocation.status = REVOCATION_STATUS.STALE;

    await expect(
      production.changeEnvironment(admin(), {
        environment: 'production',
        confirmDocument: ISSUER_CNPJ,
      }),
    ).rejects.toMatchObject({
      details: [expect.objectContaining({ code: 'certificate_not_revoked' })],
    });
  });

  it('goes back to homologation freely and when the certificate is replaced', async () => {
    await configuredIssuer();
    await production.checkCertificate('production');
    await production.changeEnvironment(admin(), {
      environment: 'production',
      confirmDocument: ISSUER_CNPJ,
    });

    const back = await production.changeEnvironment(
      admin([PERMISSION.CONFIGURE_COMPANY]),
      { environment: 'restricted' },
    );
    expect(back.settings).toMatchObject({
      environment: 'restricted',
      production: { enabled: false, enabledAt: null },
    });

    await production.changeEnvironment(admin(), {
      environment: 'production',
      confirmDocument: ISSUER_CNPJ,
    });
    await settings.saveCertificate({ pfxBase64, password: PFX_PASSWORD });
    const replaced = await production.status();
    expect(replaced.settings.environment).toBe('restricted');
    expect(replaced.productionChecklist.missing).toContain(
      'production_sefin_confirmed',
    );
  });
});

describe('Local credentials', () => {
  it('creates, lists and revokes integration keys of the issuer', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));

    const issued = await credentials.create('operator');
    const [listed] = await credentials.list();
    const keyId = listed?.keyId ?? '';

    expect(issued.apiKey).toContain(keyId);
    expect(listed).toMatchObject({ isOperator: true, revokedAt: null });

    await credentials.revoke(keyId);
    const [revoked] = await credentials.list();
    expect(revoked?.revokedAt).not.toBeNull();
    await expect(credentials.revoke(keyId)).rejects.toMatchObject({
      code: 'api_key_not_found',
    });
  });

  it('never revokes the panel credential through the API key route', async () => {
    await settings.saveCompany(company(ISSUER_CNPJ));
    await credentials.rotatePanelCredential();
    const panel = await connection.db.execute<{ key_id: string }>(
      sql`SELECT key_id FROM nfse_api_keys WHERE kind = 'panel'`,
    );

    await expect(
      credentials.revoke(panel.rows[0]?.key_id ?? ''),
    ).rejects.toMatchObject({ code: 'api_key_not_found' });
  });
});
