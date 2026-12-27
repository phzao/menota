import { spawnSync } from 'node:child_process';

import { sql } from 'drizzle-orm';

import { pgDump, pgRestore } from '../src/shared/db/backup/pg-tools';
import {
  assertToolsMatchServer,
  toolMajorVersion,
} from '../src/shared/db/backup/tool-version';
import { DatabaseConnection } from '../src/shared/db/database.module';
import { applyMigrations } from '../src/shared/db/migrations';
import { DrizzleRestoreRepository } from '../src/shared/settings/store/drizzle-restore.repository';

import type { ThrowawayDatabase } from './support/databases';
import { createThrowawayDatabase } from './support/databases';

const SERVER_MAJOR_VERSION = 16;

function matchesServer(tool: string): boolean {
  const { stdout } = spawnSync(tool, ['--version'], { encoding: 'utf8' });
  return toolMajorVersion(stdout ?? '') === SERVER_MAJOR_VERSION;
}

const toolsMatch = ['pg_dump', 'pg_restore'].every(matchesServer);
if (!toolsMatch && process.env.CI) {
  throw new Error('CI needs pg_dump and pg_restore 16');
}
const describeWithTools = toolsMatch ? describe : describe.skip;

describeWithTools('PostgreSQL tools', () => {
  let database: ThrowawayDatabase;
  let connection: DatabaseConnection;
  let restores: DrizzleRestoreRepository;

  beforeAll(async () => {
    database = await createThrowawayDatabase();
    await applyMigrations(database.url);
    connection = new DatabaseConnection(database.url);
    restores = new DrizzleRestoreRepository(connection);
  });

  afterAll(async () => {
    await connection?.onModuleDestroy();
    await database?.drop();
  });

  it('accepts the tools of the server version', async () => {
    await expect(
      assertToolsMatchServer(connection.db),
    ).resolves.toBeUndefined();
  });

  it('puts back what was dumped, with its migration history', async () => {
    await connection.db.execute(
      sql`INSERT INTO nfse_contributors (document_type, document) VALUES ('cnpj', '12345678000195')`,
    );
    const migrations = await restores.appliedMigrations();
    const dump = await pgDump(database.url);

    await restores.resetDatabase({ requireEmpty: false });
    await pgRestore(database.url, dump);

    const contributors = await connection.db.execute(
      sql`SELECT document FROM nfse_contributors`,
    );
    expect(migrations).toBeGreaterThan(0);
    expect(await restores.appliedMigrations()).toBe(migrations);
    expect(contributors.rows).toEqual([{ document: '12345678000195' }]);
  });
});
