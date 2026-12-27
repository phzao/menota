import { ConfigurationError } from '../config/configuration.error';
import type { BaselineResult } from '../shared/db/baseline';
import { BASELINE_RESULT, baselineDatabase } from '../shared/db/baseline';
import { describeDifference } from '../shared/db/catalog/schema-catalog';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;

function report(result: BaselineResult): boolean {
  switch (result.status) {
    case BASELINE_RESULT.MARKED:
      process.stdout.write(
        `Schema matches the migrations. ${result.migrations} migrations registered as applied; run db:migrate from now on.\n`,
      );
      return true;
    case BASELINE_RESULT.ALREADY_VERSIONED:
      process.stdout.write(
        'The database already has migration history. Nothing to do; use db:migrate.\n',
      );
      return true;
    case BASELINE_RESULT.EMPTY_DATABASE:
      process.stdout.write(
        'The database has no me-nota tables. Nothing to do; use db:migrate.\n',
      );
      return true;
    case BASELINE_RESULT.DIVERGED:
      process.stderr.write(
        'The schema does not match the migrations. Nothing was changed.\n' +
          'Update the database with db:push from this version and run db:baseline again.\n',
      );
      for (const difference of result.differences) {
        process.stderr.write(`- ${describeDifference(difference)}\n`);
      }
      return false;
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigurationError('DATABASE_URL is required');

  if (!report(await baselineDatabase(databaseUrl))) {
    process.exitCode = EXIT_FAILURE;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Baseline failed: ${failureReason(error)}\n`);
  process.exitCode = EXIT_FAILURE;
});
