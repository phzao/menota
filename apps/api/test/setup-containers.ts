import type { StartedTestContainer } from 'testcontainers';
import { GenericContainer, Wait } from 'testcontainers';

import {
  BASELINE_REQUIRED_MESSAGE,
  MIGRATION_OUTCOME,
} from '../src/shared/db/migration-state';
import { applyMigrations } from '../src/shared/db/migrations';

const POSTGRES_IMAGE = 'postgres:16-alpine';

let postgres: StartedTestContainer | null = null;

async function migrateSchema(databaseUrl: string): Promise<void> {
  const outcome = await applyMigrations(databaseUrl);
  if (outcome === MIGRATION_OUTCOME.BASELINE_REQUIRED) {
    throw new Error(BASELINE_REQUIRED_MESSAGE);
  }
}

async function startPostgres(): Promise<string> {
  postgres = await new GenericContainer(POSTGRES_IMAGE)
    .withEnvironment({
      POSTGRES_USER: 'nfse_test',
      POSTGRES_PASSWORD: 'nfse_test',
      POSTGRES_DB: 'nfse_test',
    })
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forHealthCheck())
    .withHealthCheck({
      test: ['CMD-SHELL', 'pg_isready -U nfse_test -d nfse_test'],
      interval: 1000,
      timeout: 3000,
      retries: 30,
    })
    .start();

  return `postgresql://nfse_test:nfse_test@${postgres.getHost()}:${postgres.getMappedPort(5432)}/nfse_test`;
}

export async function startContainers(): Promise<void> {
  if (postgres) return;

  const externalUrl = process.env.TEST_DATABASE_URL;
  const databaseUrl = externalUrl ?? (await startPostgres());
  process.env.DATABASE_URL = databaseUrl;

  try {
    await migrateSchema(databaseUrl);
  } catch (error) {
    await stopContainers();
    throw error;
  }
}

export async function stopContainers(): Promise<void> {
  if (!postgres) return;

  const current = postgres;
  postgres = null;
  await current.stop();
}
