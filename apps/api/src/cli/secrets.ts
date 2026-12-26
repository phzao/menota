import { randomBytes } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { APP_MODE } from '../config/app-config';
import { ConfigurationError } from '../config/configuration.error';
import {
  LOCAL_DEFAULT_DIRECTORIES,
  readAppMode,
} from '../config/env.validation';
import type { ApiKeySecretSet } from '../shared/secrets/local-secrets';
import {
  LOCAL_SECRETS_FILE,
  parseLocalSecrets,
  rotateApiKeySecrets,
} from '../shared/secrets/local-secrets';
import type { LockHold } from '../shared/settings/store/session-lock';
import {
  runWithSessionLock,
  SESSION_LOCK_KEY,
} from '../shared/settings/store/session-lock';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;
const ROTATE_FLAG = '--rotate';
const FILE_MODE = 0o600;
const JSON_INDENT = 2;
const TEMPORARY_SUFFIX = '.partial';

function printServerSecrets(set: ApiKeySecretSet): void {
  process.stdout.write(
    `NFSE_API_KEY_SECRETS=${JSON.stringify(set.secrets)}\nNFSE_ACTIVE_KEY_VERSION=${set.activeVersion}\n`,
  );
}

function currentServerSecrets(): ApiKeySecretSet {
  const raw = process.env.NFSE_API_KEY_SECRETS;
  const activeVersion = process.env.NFSE_ACTIVE_KEY_VERSION ?? '';
  const secrets: unknown = raw ? JSON.parse(raw) : null;
  const valid =
    secrets !== null &&
    typeof secrets === 'object' &&
    Object.values(secrets).every((value) => typeof value === 'string');
  if (!valid) {
    throw new ConfigurationError('NFSE_API_KEY_SECRETS is missing or invalid');
  }
  return { secrets: secrets as Record<string, string>, activeVersion };
}

async function rotateLocal(hold: LockHold): Promise<void> {
  const directory =
    process.env.ME_NOTA_SECRETS_DIR?.trim() ||
    LOCAL_DEFAULT_DIRECTORIES.SECRETS;
  const path = join(directory, LOCAL_SECRETS_FILE);
  const secrets = parseLocalSecrets(await readFile(path, 'utf8'));
  if (!secrets)
    throw new ConfigurationError(`${path} is not a valid secrets file`);

  const rotated = rotateApiKeySecrets(
    { secrets: secrets.apiKeySecrets, activeVersion: secrets.activeKeyVersion },
    randomBytes,
  );
  const updated = {
    ...secrets,
    apiKeySecrets: { ...rotated.secrets },
    activeKeyVersion: rotated.activeVersion,
  };
  const partial = `${path}${TEMPORARY_SUFFIX}`;
  await writeFile(partial, `${JSON.stringify(updated, null, JSON_INDENT)}\n`, {
    mode: FILE_MODE,
  });
  await hold.assertHeld();
  await rename(partial, path);
  process.stdout.write(
    `New API key secret version ${rotated.activeVersion}. Restart the API; existing keys keep working.\n`,
  );
}

async function main(): Promise<void> {
  const rotate = process.argv.includes(ROTATE_FLAG);
  if (readAppMode(process.env) === APP_MODE.LOCAL) {
    if (!rotate) {
      process.stdout.write(
        'ME_NOTA_MODE=local generates its secrets automatically.\n',
      );
      return;
    }
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) throw new ConfigurationError('DATABASE_URL is missing');
    // A backup or a restore must not see the file change halfway.
    await runWithSessionLock(
      databaseUrl,
      SESSION_LOCK_KEY.SETTINGS,
      rotateLocal,
    );
    return;
  }

  const current = rotate
    ? currentServerSecrets()
    : { secrets: {}, activeVersion: '' };
  printServerSecrets(rotateApiKeySecrets(current, randomBytes));
}

main().catch((error: unknown) => {
  process.stderr.write(`Secrets command failed: ${failureReason(error)}\n`);
  process.exitCode = EXIT_FAILURE;
});
