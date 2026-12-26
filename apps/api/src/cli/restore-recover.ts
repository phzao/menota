import { join } from 'node:path';

import { loadRuntimeConfig } from '../config/runtime-config';
import {
  readRestoreMarker,
  RESTORE_MARKER_FILE,
} from '../shared/backup/restore-marker';
import { readEncryptedFile } from '../shared/db/backup/encrypted-file';
import { pgRestore } from '../shared/db/backup/pg-tools';
import { TOOL_TIME_LIMIT_MS } from '../shared/db/backup/tool-time-limits';
import { assertToolsMatchServer } from '../shared/db/backup/tool-version';
import { DatabaseConnection } from '../shared/db/database.module';
import {
  encryptionKeyOf,
  LOCAL_SECRETS_FILE,
  parseLocalSecrets,
} from '../shared/secrets/local-secrets';
import { VolumeSecretFileStore } from '../shared/secrets/secret-file.store';
import { DrizzleRestoreRepository } from '../shared/settings/store/drizzle-restore.repository';
import type { ResetOutcome } from '../shared/settings/store/restore.repository';
import { RESET_OUTCOME } from '../shared/settings/store/restore.repository';
import type { LockHold } from '../shared/settings/store/session-lock';
import {
  combinedHold,
  runWithSessionLock,
  SESSION_LOCK_KEY,
} from '../shared/settings/store/session-lock';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;

async function renewConfigurationRevision(databaseUrl: string): Promise<void> {
  const connection = new DatabaseConnection(databaseUrl);
  try {
    await new DrizzleRestoreRepository(connection).renewConfigurationRevision();
  } finally {
    await connection.onModuleDestroy();
  }
}

function withRestoreLocks<T>(
  databaseUrl: string,
  work: (hold: LockHold) => Promise<T>,
): Promise<T> {
  return runWithSessionLock(databaseUrl, SESSION_LOCK_KEY.RESTORE, (restore) =>
    runWithSessionLock(databaseUrl, SESSION_LOCK_KEY.SETTINGS, (settings) =>
      work(combinedHold(restore, settings)),
    ),
  );
}

async function clearDatabase(
  databaseUrl: string,
  hold: LockHold,
): Promise<boolean> {
  const connection = new DatabaseConnection(databaseUrl);
  let reset: ResetOutcome;
  try {
    await assertToolsMatchServer(connection.db);
    await hold.assertHeld();
    reset = await new DrizzleRestoreRepository(connection).resetDatabase({
      requireEmpty: false,
    });
  } finally {
    await connection.onModuleDestroy();
  }
  if (reset === RESET_OUTCOME.RESET) return true;

  process.stderr.write(
    reset === RESET_OUTCOME.BUSY
      ? 'The database is in use; stop the API and run again. Nothing was changed.\n'
      : 'Other database objects depend on me-nota tables; remove them and run again. Nothing was changed.\n',
  );
  process.exitCode = EXIT_FAILURE;
  return false;
}

async function main(): Promise<void> {
  const config = await loadRuntimeConfig(process.env);
  if (!config.local) {
    process.stderr.write('Restore recovery only applies to local mode.\n');
    process.exitCode = EXIT_FAILURE;
    return;
  }

  const { present, marker } = await readRestoreMarker(
    config.local.secretsDirectory,
  );
  if (!present) {
    process.stdout.write('No interrupted restore found. Nothing to do.\n');
    return;
  }
  if (!marker) {
    process.stderr.write(
      `${RESTORE_MARKER_FILE} is unreadable; recover by hand from the newest pre-restore files.\n`,
    );
    process.exitCode = EXIT_FAILURE;
    return;
  }

  const files = new VolumeSecretFileStore(config);
  const previousSecrets = await files.read(marker.safetySecrets);
  const secrets = previousSecrets
    ? parseLocalSecrets(previousSecrets.toString('utf8'))
    : null;
  if (!previousSecrets || !secrets) {
    process.stderr.write(
      `${marker.safetySecrets} is missing or invalid; nothing was changed.\n`,
    );
    process.exitCode = EXIT_FAILURE;
    return;
  }

  const dump = await readEncryptedFile(
    join(config.local.backupDirectory, marker.safetyDump),
    encryptionKeyOf(secrets),
  );

  const recovered = await withRestoreLocks(
    config.database.url,
    async (hold) => {
      if (!(await clearDatabase(config.database.url, hold))) return false;
      await pgRestore(config.database.url, dump, {
        signal: hold.signal,
        timeoutMs: TOOL_TIME_LIMIT_MS.RESTORE,
      });
      await hold.assertHeld();
      await renewConfigurationRevision(config.database.url);
      await files.write(LOCAL_SECRETS_FILE, previousSecrets);
      await files.remove(RESTORE_MARKER_FILE);
      return true;
    },
  );
  if (!recovered) return;

  process.stdout.write(
    `Installation from ${marker.startedAt} put back. Start the API and restore the backup again if needed.\n`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`Restore recovery failed: ${failureReason(error)}\n`);
  process.exitCode = EXIT_FAILURE;
});
