import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { ManualBackupService } from '../src/modules/backup/application/manual-backup.service';
import { BackupModule } from '../src/modules/backup/backup.module';
import type { DatabaseTools } from '../src/modules/backup/domain/ports/database-tools';
import { DATABASE_TOOLS } from '../src/modules/backup/domain/ports/database-tools';
import { LocalSettingsService } from '../src/modules/settings/application/local-settings.service';
import { LocalSettingsModule } from '../src/modules/settings/settings.module';
import { PERMISSION } from '../src/shared/access/permissions';
import {
  openArchive,
  unpackArchive,
} from '../src/shared/backup/manual-archive';
import { ICP_TRUST_STORE } from '../src/shared/certificate/trust-store';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { PROCESS_RESTARTER } from '../src/shared/runtime/process-restarter';
import {
  generateLocalSecrets,
  LOCAL_SECRETS_FILE,
} from '../src/shared/secrets/local-secrets';
import type { SettingsRepository } from '../src/shared/settings/store/settings.repository';
import { SETTINGS_REPOSITORY } from '../src/shared/settings/store/settings.repository';

import { clearApiKeys } from './support/databases';
import { syntheticIcpCertificate } from './support/synthetic-certificate';

jest.mock('../src/shared/db/backup/pg-tools', () => ({
  ...jest.requireActual<object>('../src/shared/db/backup/pg-tools'),
  pgDump: async () => Buffer.from('synthetic dump'),
}));

const ISSUER_CNPJ = '12345678000195';
const PFX_PASSWORD = 'synthetic-password';
const BACKUP_PASSWORD = 'synthetic-backup-password';
const YEARS_AHEAD = new Date('2046-01-01T12:00:00Z');

const identity: KeyIdentity = {
  id: '00000000-0000-4000-8000-000000000001',
  contributorIds: [],
  permissions: Object.values(PERMISSION),
};

let workDirectory: string;
let testingModule: TestingModule;
let connection: DatabaseConnection;
let repository: SettingsRepository;
let certificate: ReturnType<typeof syntheticIcpCertificate>;

beforeAll(async () => {
  await clearApiKeys();
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-backup-certificate-'));
  certificate = syntheticIcpCertificate(ISSUER_CNPJ, PFX_PASSWORD);
  const secrets = generateLocalSecrets((size) => Buffer.alloc(size, 7));
  testingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(
        loadAppConfig(
          {
            ME_NOTA_MODE: 'local',
            DATABASE_URL: process.env.DATABASE_URL,
            ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
            ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
            ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
          },
          secrets,
        ),
      ),
      DatabaseModule,
      LocalSettingsModule,
      BackupModule,
    ],
  })
    .overrideProvider(ICP_TRUST_STORE)
    .useValue({
      anchors: async () => ({ roots: [certificate.root], intermediates: [] }),
    })
    .overrideProvider(PROCESS_RESTARTER)
    .useValue({ schedule: () => undefined })
    .compile();

  connection = testingModule.get(DatabaseConnection);
  repository = testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
  jest
    .spyOn(testingModule.get<DatabaseTools>(DATABASE_TOOLS), 'assertCompatible')
    .mockResolvedValue(undefined);
  await connection.db.execute(
    sql`TRUNCATE nfse_settings, nfse_restores, nfse_events, nfse_operations, nfse_contributors, nfse_api_keys`,
  );
  await testingModule.get(LocalSettingsService).saveCompany({
    document: ISSUER_CNPJ,
    municipalityCode: '4205407',
    simpleNationalOption: '1',
    specialRegime: '0',
  });
  await uploadCertificate();
  writeFileSync(
    join(workDirectory, 'secrets', LOCAL_SECRETS_FILE),
    JSON.stringify(secrets),
  );
});

afterAll(async () => {
  await testingModule?.close();
  await clearApiKeys();
  rmSync(workDirectory, { recursive: true, force: true });
});

beforeEach(async () => {
  await connection.db.execute(
    sql`UPDATE nfse_settings SET last_manual_backup_at = NULL`,
  );
});

function uploadCertificate() {
  return testingModule.get(LocalSettingsService).saveCertificate({
    pfxBase64: certificate.pfxBase64,
    password: PFX_PASSWORD,
  });
}

function exportBackup() {
  return testingModule
    .get(ManualBackupService)
    .export(identity, BACKUP_PASSWORD);
}

async function certificatePath(): Promise<string> {
  const stored = (await repository.read()).certificate;
  return join(workDirectory, 'secrets', String(stored?.file));
}

async function exportedFiles(): Promise<string[]> {
  const { data } = await exportBackup();
  const archive = unpackArchive(await openArchive(data, BACKUP_PASSWORD));
  return [...archive.files.keys()].sort();
}

describe('Manual backup with a certificate', () => {
  it('packs a certificate that opens, even after it expires', async () => {
    jest.useFakeTimers({
      now: YEARS_AHEAD,
      doNotFake: [
        'clearImmediate',
        'clearInterval',
        'clearTimeout',
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'setInterval',
        'setTimeout',
      ],
    });
    try {
      expect(await exportedFiles()).toEqual([
        'certificate.pfx',
        'database.dump',
        'secrets.json',
      ]);
    } finally {
      jest.useRealTimers();
    }
    expect((await repository.read()).lastManualBackupAt).not.toBeNull();
  });

  it.each([
    ['missing', async () => rmSync(await certificatePath())],
    ['empty', async () => writeFileSync(await certificatePath(), '')],
    [
      'protected by another password',
      async () =>
        writeFileSync(
          await certificatePath(),
          Buffer.from(
            syntheticIcpCertificate(ISSUER_CNPJ, 'another').pfxBase64,
            'base64',
          ),
        ),
    ],
    [
      'another certificate',
      async () =>
        writeFileSync(
          await certificatePath(),
          Buffer.from(
            syntheticIcpCertificate(ISSUER_CNPJ, PFX_PASSWORD).pfxBase64,
            'base64',
          ),
        ),
    ],
  ])('refuses the package when the file is %s', async (_label, damage) => {
    await uploadCertificate();
    await damage();

    await expect(exportBackup()).rejects.toMatchObject({
      code: 'backup_certificate_unusable',
    });
    expect((await repository.read()).lastManualBackupAt).toBeNull();
  });

  it('exports an installation without a certificate', async () => {
    await repository.clearCertificate();

    expect(await exportedFiles()).toEqual(['database.dump', 'secrets.json']);
  });
});
