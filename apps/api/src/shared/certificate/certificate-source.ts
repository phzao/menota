import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import { open } from '../crypto/secret-box';
import { hasErrorCode } from '../errors/error-code';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
  StoredCertificate,
  StoredSettings,
} from '../settings/store/settings.repository';

import {
  CERTIFICATE_ERROR,
  CertificateError,
  isCertificateUnreadable,
} from './certificate.port';

export const CERTIFICATE_SOURCE = 'CERTIFICATE_SOURCE';
export const MAX_PFX_BYTES = 1048576;
export const CERTIFICATE_PASSWORD_CONTEXT = 'me-nota:certificate-password';

export interface CertificateSourceMaterial {
  pfx: Buffer;
  password: string;
}

export interface CertificateSource {
  readonly checkedAtStartup: boolean;
  isConfigured(): Promise<boolean>;
  load(settings?: StoredSettings): Promise<CertificateSourceMaterial>;
}

export function assertPfxSize(pfx: Buffer): void {
  if (pfx.length === 0 || pfx.length > MAX_PFX_BYTES) {
    throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_INVALID);
  }
}

async function readPfx(path: string): Promise<Buffer> {
  let pfx: Buffer;
  try {
    pfx = await readFile(path);
  } catch (error) {
    if (hasErrorCode(error)) {
      throw new CertificateError(CERTIFICATE_ERROR.CONFIGURATION_ERROR);
    }
    throw error;
  }
  assertPfxSize(pfx);
  return pfx;
}

function requiredCertificate(settings: StoredSettings): StoredCertificate {
  if (!settings.certificate) {
    throw new CertificateError(CERTIFICATE_ERROR.CONFIGURATION_ERROR);
  }
  return settings.certificate;
}

@Injectable()
export class EnvCertificateSource implements CertificateSource {
  readonly checkedAtStartup: boolean = true;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async isConfigured(): Promise<boolean> {
    return this.config.nfse.certificate !== null;
  }

  async load(): Promise<CertificateSourceMaterial> {
    const settings = this.config.nfse.certificate;
    if (!settings) {
      throw new CertificateError(CERTIFICATE_ERROR.CONFIGURATION_ERROR);
    }
    return { pfx: await readPfx(settings.path), password: settings.password };
  }
}

@Injectable()
export class LocalCertificateSource implements CertificateSource {
  readonly checkedAtStartup: boolean = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
  ) {}

  async isConfigured(): Promise<boolean> {
    return (await this.settings.read()).certificate !== null;
  }

  async load(settings?: StoredSettings): Promise<CertificateSourceMaterial> {
    if (settings) return this.material(requiredCertificate(settings));

    const stored = requiredCertificate(await this.settings.read());
    try {
      return await this.material(stored);
    } catch (error) {
      if (!isCertificateUnreadable(error)) throw error;

      // A replacement may have removed the file after the first read.
      const current = requiredCertificate(await this.settings.read());
      if (current.file === stored.file) throw error;
      return this.material(current);
    }
  }

  private async material(
    stored: StoredCertificate,
  ): Promise<CertificateSourceMaterial> {
    const local = this.config.local;
    if (!local) {
      throw new CertificateError(CERTIFICATE_ERROR.CONFIGURATION_ERROR);
    }

    return {
      pfx: await readPfx(join(local.secretsDirectory, stored.file)),
      password: open(
        stored.passwordSealed,
        local.encryptionKey,
        CERTIFICATE_PASSWORD_CONTEXT,
      ),
    };
  }
}
