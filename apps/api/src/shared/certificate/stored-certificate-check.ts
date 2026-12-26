import { Injectable } from '@nestjs/common';

import { open, SecretBoxError } from '../crypto/secret-box';
import { StoredCertificate } from '../settings/store/settings.repository';

import { CERTIFICATE_ERROR, CertificateError } from './certificate.port';
import { isCertificateFile } from './certificate-file';
import { CertificateInspector } from './certificate-inspector';
import {
  assertPfxSize,
  CERTIFICATE_PASSWORD_CONTEXT,
} from './certificate-source';

@Injectable()
export class StoredCertificateCheck {
  constructor(private readonly inspector: CertificateInspector) {}

  async opens(
    stored: StoredCertificate,
    pfx: Buffer | null,
    encryptionKey: Buffer,
  ): Promise<boolean> {
    if (!pfx || !isCertificateFile(stored.file)) return false;

    try {
      assertPfxSize(pfx);
      const password = open(
        stored.passwordSealed,
        encryptionKey,
        CERTIFICATE_PASSWORD_CONTEXT,
      );
      return (await this.inspector.digest(pfx, password)) === stored.digest;
    } catch (error) {
      const unusable =
        error instanceof SecretBoxError ||
        (error instanceof CertificateError &&
          error.code !== CERTIFICATE_ERROR.CONFIGURATION_ERROR);
      if (unusable) return false;
      throw error;
    }
  }
}
