import { ConfigurationError } from '../config/configuration.error';
import {
  BASELINE_REQUIRED_MESSAGE,
  MIGRATION_OUTCOME,
} from '../shared/db/migration-state';
import { applyMigrations } from '../shared/db/migrations';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigurationError('DATABASE_URL is required');

  const outcome = await applyMigrations(databaseUrl);
  if (outcome === MIGRATION_OUTCOME.BASELINE_REQUIRED) {
    process.stderr.write(`${BASELINE_REQUIRED_MESSAGE}\n`);
    process.exitCode = EXIT_FAILURE;
    return;
  }

  process.stdout.write('Migrations applied.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`Migration failed: ${failureReason(error)}\n`);
  process.exitCode = EXIT_FAILURE;
});
