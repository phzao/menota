import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import type { ContributorRepository } from '../src/modules/access/domain/ports/contributor.repository';
import { CONTRIBUTOR_REPOSITORY } from '../src/modules/access/domain/ports/contributor.repository';
import { ServiceTemplateService } from '../src/modules/service-templates/application/service-template.service';
import type { ServiceTemplateInput } from '../src/modules/service-templates/domain/service-template.types';
import { ServiceTemplatesModule } from '../src/modules/service-templates/service-templates.module';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { generateLocalSecrets } from '../src/shared/secrets/local-secrets';
import type { SettingsRepository } from '../src/shared/settings/store/settings.repository';
import { SETTINGS_REPOSITORY } from '../src/shared/settings/store/settings.repository';

import { clearApiKeys } from './support/databases';

const ISSUER = {
  document: { type: 'cnpj', value: '12345678000195' },
  municipalityCode: '4205407',
  municipalRegistration: null,
  simpleNationalOption: '3',
  specialRegime: '0',
  simpleNationalTaxRegime: '1',
} as const;

const consulting: ServiceTemplateInput = {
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
};

let workDirectory: string;
let testingModule: TestingModule;
let templates: ServiceTemplateService;
let connection: DatabaseConnection;

beforeAll(async () => {
  await clearApiKeys();
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-templates-'));
  const config = loadAppConfig(
    {
      ME_NOTA_MODE: 'local',
      DATABASE_URL: process.env.DATABASE_URL,
      ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
      ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
      ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
    },
    generateLocalSecrets((size) => Buffer.alloc(size, 7)),
  );

  testingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot(config),
      DatabaseModule,
      ServiceTemplatesModule,
    ],
  }).compile();
  await testingModule.init();

  templates = testingModule.get(ServiceTemplateService);
  connection = testingModule.get(DatabaseConnection);
});

afterAll(async () => {
  await testingModule?.close();
  await clearApiKeys();
  rmSync(workDirectory, { recursive: true, force: true });
});

beforeEach(async () => {
  await connection.db.execute(
    sql`TRUNCATE nfse_settings, nfse_service_templates, nfse_contributors`,
  );
});

async function configureIssuer(): Promise<void> {
  await testingModule
    .get<ContributorRepository>(CONTRIBUTOR_REPOSITORY)
    .upsertByDocument(ISSUER.document);
  await testingModule
    .get<SettingsRepository>(SETTINGS_REPOSITORY)
    .saveIssuer({ issuer: ISSUER, clearCertificate: false });
}

describe('Service templates', () => {
  it('needs the issuer before any template', async () => {
    await expect(templates.list(false)).rejects.toMatchObject({
      code: 'issuer_not_configured',
    });
  });

  it('creates a template with the issuer municipality by default', async () => {
    await configureIssuer();

    const created = await templates.create(consulting);
    const listed = await templates.list(false);

    expect(created).toMatchObject({
      name: 'Consulting',
      providedAtMunicipalityCode: '4205407',
      active: true,
    });
    expect(created).not.toHaveProperty('contributorId');
    expect(listed.map((template) => template.id)).toEqual([created.id]);
  });

  it('refuses a template that would produce an invalid DPS', async () => {
    await configureIssuer();

    await expect(
      templates.create({
        ...consulting,
        totalTaxPercentage: null,
        totalTaxIndicator: '0',
      }),
    ).rejects.toMatchObject({
      code: 'invalid_service_template',
      details: [expect.objectContaining({ path: 'totalTaxIndicator' })],
    });
  });

  it('keeps names unique among active templates only', async () => {
    await configureIssuer();
    const first = await templates.create(consulting);

    await expect(templates.create(consulting)).rejects.toMatchObject({
      code: 'service_template_name_taken',
    });

    await templates.deactivate(first.id);
    const second = await templates.create(consulting);
    const all = await templates.list(true);

    expect(second.id).not.toBe(first.id);
    expect(all).toHaveLength(2);
    expect(await templates.list(false)).toEqual([
      expect.objectContaining({ id: second.id }),
    ]);
  });

  it('updates and reactivates a template', async () => {
    await configureIssuer();
    const created = await templates.create(consulting);
    await templates.deactivate(created.id);

    const updated = await templates.update(created.id, {
      ...consulting,
      description: 'Monthly consulting',
      providedAtMunicipalityCode: '4106902',
    });

    expect(updated).toMatchObject({
      description: 'Monthly consulting',
      providedAtMunicipalityCode: '4106902',
      active: true,
    });
  });

  it('does not reach templates of another contributor', async () => {
    await configureIssuer();
    const created = await templates.create(consulting);
    await connection.db.execute(
      sql`UPDATE nfse_service_templates SET contributor_id = gen_random_uuid() WHERE id = ${created.id}`,
    );

    await expect(templates.get(created.id)).rejects.toMatchObject({
      code: 'service_template_not_found',
    });
    expect(await templates.list(true)).toEqual([]);
  });
});
