import { randomBytes } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ConfigurationError } from '@config/configuration.error';

import { hasErrorCode } from '../errors/error-code';

import type { LocalSecrets } from './local-secrets';
import {
  generateLocalSecrets,
  LOCAL_SECRETS_FILE,
  parseLocalSecrets,
} from './local-secrets';

const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const GROUP_AND_OTHER_BITS = 0o077;
const JSON_INDENT = 2;
const FILE_EXISTS = 'EEXIST';
const FILE_MISSING = 'ENOENT';

async function readExisting(path: string): Promise<LocalSecrets | null> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (hasErrorCode(error) && error.code === FILE_MISSING) return null;
    throw error;
  }

  const info = await stat(path);
  if ((info.mode & GROUP_AND_OTHER_BITS) !== 0) {
    throw new ConfigurationError(
      `${path} must be readable only by its owner (chmod 600)`,
    );
  }

  const secrets = parseLocalSecrets(text);
  if (!secrets) {
    throw new ConfigurationError(`${path} is not a valid me-nota secrets file`);
  }
  return secrets;
}

async function createNew(path: string): Promise<boolean> {
  const content = `${JSON.stringify(generateLocalSecrets(randomBytes), null, JSON_INDENT)}\n`;
  try {
    await writeFile(path, content, { mode: FILE_MODE, flag: 'wx' });
    return true;
  } catch (error) {
    if (hasErrorCode(error) && error.code === FILE_EXISTS) return false;
    throw error;
  }
}

export async function ensureLocalSecrets(
  directory: string,
): Promise<LocalSecrets> {
  await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
  const path = join(directory, LOCAL_SECRETS_FILE);

  const existing = await readExisting(path);
  if (existing) return existing;

  await createNew(path);
  const created = await readExisting(path);
  if (!created) {
    throw new ConfigurationError(`${path} could not be created`);
  }
  return created;
}
