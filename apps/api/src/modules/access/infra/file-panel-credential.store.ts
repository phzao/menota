import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import { hasErrorCode } from '@shared/errors/error-code';

import { PanelCredentialStore } from '../domain/ports/panel-credential.store';

export const PANEL_CREDENTIAL_FILE = 'credential';
const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const TEMPORARY_SUFFIX = '.partial';
const FILE_MISSING = 'ENOENT';

@Injectable()
export class FilePanelCredentialStore implements PanelCredentialStore {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async read(): Promise<string | null> {
    const directory = this.directory();
    if (!directory) return null;

    try {
      const content = await readFile(
        join(directory, PANEL_CREDENTIAL_FILE),
        'utf8',
      );
      return content.trim() || null;
    } catch (error) {
      if (hasErrorCode(error) && error.code === FILE_MISSING) return null;
      throw error;
    }
  }

  async write(apiKey: string): Promise<void> {
    const directory = this.directory();
    if (!directory) return;

    await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
    const path = join(directory, PANEL_CREDENTIAL_FILE);
    const partial = `${path}${TEMPORARY_SUFFIX}`;
    await writeFile(partial, `${apiKey}\n`, { mode: FILE_MODE });
    await rename(partial, path);
  }

  private directory(): string | null {
    return this.config.local?.panelDirectory ?? null;
  }
}
