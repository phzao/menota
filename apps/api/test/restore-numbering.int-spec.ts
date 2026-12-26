import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';

import { ConfigModule } from '../src/config/config.module';
import { loadAppConfig } from '../src/config/env.validation';
import type { KeyIdentity } from '../src/modules/access/domain/access.types';
import { NumberingService } from '../src/modules/backup/application/numbering.service';
import { BackupModule } from '../src/modules/backup/backup.module';
import { PERMISSION } from '../src/shared/access/permissions';
import {
  DatabaseConnection,
  DatabaseModule,
} from '../src/shared/db/database.module';
import { generateLocalSecrets } from '../src/shared/secrets/local-secrets';
import type { RestoreRepository } from '../src/shared/settings/store/restore.repository';
import {
  NUMBERING_DECISION,
  RESTORE_REPOSITORY,
} from '../src/shared/settings/store/restore.repository';
import type { SettingsRepository } from '../src/shared/settings/store/settings.repository';
import { SETTINGS_REPOSITORY } from '../src/shared/settings/store/settings.repository';

import { clearApiKeys } from './support/databases';

let workDirectory: string;
let testingModule: TestingModule;
let connection: DatabaseConnection;
let numbering: NumberingService;
let restores: RestoreRepository;
let settings: SettingsRepository;

const identity: KeyIdentity = {
  id: '00000000-0000-4000-8000-000000000009',
  contributorIds: [],
  permissions: Object.values(PERMISSION),
};

async function operation(
  key: string,
  series: string,
  state: string,
): Promise<void> {
  await connection.db.execute(
    sql`INSERT INTO nfse_operations (contributor_id, api_key_id, client_idempotency_key, request_sha256, series, dps_number, dps_id, layout, environment, state, attempt_number, reconciliation_count, lease_owner, lease_expires_at)
        VALUES (gen_random_uuid(), gen_random_uuid(), ${key}, 'hash', ${series}, '1', ${`DPS-${key}`}, 'layout', 'restricted', ${state}, 0, 0, gen_random_uuid(), now())`,
  );
}

beforeAll(async () => {
  await clearApiKeys();
  workDirectory = mkdtempSync(join(tmpdir(), 'me-nota-numbering-'));
  const config = loadAppConfig(
    {
      ME_NOTA_MODE: 'local',
      DATABASE_URL: process.env.DATABASE_URL,
      ME_NOTA_SECRETS_DIR: join(workDirectory, 'secrets'),
      ME_NOTA_BACKUP_DIR: join(workDirectory, 'backups'),
      ME_NOTA_PANEL_DIR: join(workDirectory, 'panel'),
    },
    generateLocalSecrets((size) => Buffer.alloc(size, 5)),
  );
  testingModule = await Test.createTestingModule({
    imports: [ConfigModule.forRoot(config), DatabaseModule, BackupModule],
  }).compile();
  await testingModule.init();

  connection = testingModule.get(DatabaseConnection);
  numbering = testingModule.get(NumberingService);
  restores = testingModule.get<RestoreRepository>(RESTORE_REPOSITORY);
  settings = testingModule.get<SettingsRepository>(SETTINGS_REPOSITORY);
});

afterAll(async () => {
  await connection?.db.execute(
    sql`TRUNCATE nfse_restores, nfse_operations, nfse_settings`,
  );
  await testingModule?.close();
  await clearApiKeys();
  rmSync(workDirectory, { recursive: true, force: true });
});

beforeEach(async () => {
  await connection.db.execute(
    sql`TRUNCATE nfse_settings, nfse_restores, nfse_events, nfse_operations, nfse_dps_environment_counters, nfse_dps_counters`,
  );
});

describe('After a restore', () => {
  it('moves unfinished operations to uncertain and keeps final ones', async () => {
    await operation('allocated', '1', 'allocated');
    await operation('signed', '1', 'signed');
    await operation('authorized', '1', 'authorized');
    await operation('attention', '1', 'needs_attention');

    const counts = await restores.normalizeUnfinished();
    const states = await connection.db.execute<{
      key: string;
      state: string;
      lease: string | null;
    }>(
      sql`SELECT client_idempotency_key AS key, state, lease_owner AS lease FROM nfse_operations ORDER BY key`,
    );

    expect(counts.operations).toBe(2);
    expect(states.rows).toEqual([
      { key: 'allocated', state: 'uncertain', lease: null },
      { key: 'attention', state: 'needs_attention', lease: expect.any(String) },
      { key: 'authorized', state: 'authorized', lease: expect.any(String) },
      { key: 'signed', state: 'uncertain', lease: null },
    ]);
  });

  it('records a new series only when it was never used', async () => {
    await settings.useRestricted();
    await restores.record(new Date('2026-12-20T12:00:00Z'));
    await operation('old', '1', 'authorized');
    await operation('other-series', '7', 'authorized');

    await expect(
      numbering.decide(identity, {
        decision: NUMBERING_DECISION.NEW_SERIES,
        series: '7',
        confirmed: true,
      }),
    ).rejects.toMatchObject({ code: 'series_in_use' });

    await numbering.decide(identity, {
      decision: NUMBERING_DECISION.NEW_SERIES,
      series: '2',
      confirmed: true,
    });

    expect((await settings.read()).dpsSeries).toBe('2');
    expect(await restores.latest()).toMatchObject({
      numberingDecision: 'new_series',
      decidedSeries: '2',
    });
  });

  it('continues the series only without uncertain operations in it', async () => {
    await settings.useRestricted();
    await restores.record(new Date('2026-12-20T12:00:00Z'));
    await operation('unsure', '1', 'uncertain');

    await expect(
      numbering.decide(identity, {
        decision: NUMBERING_DECISION.CONTINUE_SERIES,
        confirmed: true,
      }),
    ).rejects.toMatchObject({ code: 'series_has_pending_operations' });

    await connection.db.execute(
      sql`UPDATE nfse_operations SET state = 'authorized'`,
    );
    await numbering.decide(identity, {
      decision: NUMBERING_DECISION.CONTINUE_SERIES,
      confirmed: true,
    });

    expect(await restores.latest()).toMatchObject({
      numberingDecision: 'continue_series',
      decidedSeries: '1',
    });
  });

  it('needs the enable_production permission', async () => {
    await expect(
      numbering.decide(
        { ...identity, permissions: [PERMISSION.CONFIGURE_COMPANY] },
        {
          decision: NUMBERING_DECISION.NEW_SERIES,
          series: '3',
          confirmed: true,
        },
      ),
    ).rejects.toMatchObject({ code: 'missing_permission' });
  });

  it('turns production off and forgets checks from the original machine', async () => {
    await settings.enableProduction({
      enabledBy: identity.id,
      enabledAt: new Date(),
    });
    await settings.saveProductionSefinCheck({
      digest: 'a'.repeat(64),
      checkedAt: new Date(),
    });

    await restores.resetSettingsAfterRestore();
    const stored = await settings.read();

    expect(stored).toMatchObject({
      environment: 'restricted',
      productionEnabledAt: null,
      productionSefinDigest: null,
    });
  });
});
