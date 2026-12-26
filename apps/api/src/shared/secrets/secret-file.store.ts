import {
  FileHandle,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
} from 'node:fs/promises';
import { join } from 'node:path';

import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';
import { ConfigurationError } from '@config/configuration.error';

import { hasErrorCode } from '../errors/error-code';

export const SECRET_FILE_STORE = 'SECRET_FILE_STORE';

export interface SecretFileStore {
  list(): Promise<string[]>;
  read(name: string): Promise<Buffer | null>;
  write(name: string, content: Buffer): Promise<void>;
  remove(name: string): Promise<void>;
}

const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const TEMPORARY_SUFFIX = '.partial';
const FILE_MISSING = 'ENOENT';
const WINDOWS = 'win32';

async function writeDurably(path: string, content: Buffer): Promise<void> {
  const file = await open(path, 'w', FILE_MODE);
  try {
    await file.writeFile(content);
    await file.sync();
  } finally {
    await file.close();
  }
}

async function openDirectory(path: string): Promise<FileHandle | null> {
  try {
    return await open(path, 'r');
  } catch (error) {
    if (hasErrorCode(error) && error.code === FILE_MISSING) return null;
    throw error;
  }
}

// Keeps a rename or a removal after a power loss. Windows cannot sync a
// directory.
async function syncDirectory(path: string): Promise<void> {
  if (process.platform === WINDOWS) return;
  const directory = await openDirectory(path);
  if (!directory) return;
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

@Injectable()
export class VolumeSecretFileStore implements SecretFileStore {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async list(): Promise<string[]> {
    try {
      return await readdir(this.directory());
    } catch (error) {
      if (hasErrorCode(error) && error.code === FILE_MISSING) return [];
      throw error;
    }
  }

  async read(name: string): Promise<Buffer | null> {
    try {
      return await readFile(join(this.directory(), name));
    } catch (error) {
      if (hasErrorCode(error) && error.code === FILE_MISSING) return null;
      throw error;
    }
  }

  async write(name: string, content: Buffer): Promise<void> {
    const directory = this.directory();
    await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
    const path = join(directory, name);
    const partial = `${path}${TEMPORARY_SUFFIX}`;
    await writeDurably(partial, content);
    await rename(partial, path);
    await syncDirectory(directory);
  }

  async remove(name: string): Promise<void> {
    const directory = this.directory();
    await rm(join(directory, name), { force: true });
    await syncDirectory(directory);
  }

  private directory(): string {
    const directory = this.config.local?.secretsDirectory;
    if (!directory) {
      throw new ConfigurationError('Secret files are only kept in local mode');
    }
    return directory;
  }
}
