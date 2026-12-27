import { DomainError } from '../errors/domain-error';
import type { StoredSettings } from '../settings/store/settings.repository';

export const CERTIFICATE_PROVIDER = 'CERTIFICATE_PROVIDER';

export interface CertificateMaterial {
  pfx: Buffer;
  passphrase: string;
  privateKeyPem: string;
  certificatePem: string;
  expiresAt: Date;
  digest: string;
}

export const CERTIFICATE_ERROR = {
  CONFIGURATION_ERROR: 'configuration_error',
  CERTIFICATE_INVALID: 'certificate_invalid',
  CERTIFICATE_EXPIRED: 'certificate_expired',
  CERTIFICATE_HOLDER_UNVERIFIED: 'certificate_holder_unverified',
  CERTIFICATE_KEY_MISMATCH: 'certificate_key_mismatch',
  CERTIFICATE_USAGE_NOT_ALLOWED: 'certificate_usage_not_allowed',
  CERTIFICATE_CHAIN_UNTRUSTED: 'certificate_chain_untrusted',
  TRUST_STORE_INVALID: 'trust_store_invalid',
  CERTIFICATE_REVOKED: 'certificate_revoked',
} as const;

export type CertificateErrorCode =
  (typeof CERTIFICATE_ERROR)[keyof typeof CERTIFICATE_ERROR];

export class CertificateError extends DomainError<CertificateErrorCode> {
  constructor(code: CertificateErrorCode) {
    super(code);
  }
}

export function isCertificateUnreadable(error: unknown): boolean {
  return (
    error instanceof CertificateError &&
    error.code === CERTIFICATE_ERROR.CONFIGURATION_ERROR
  );
}

export interface CertificateProvider {
  // With the settings already read, loads the certificate they refer to.
  load(settings?: StoredSettings): Promise<CertificateMaterial>;
}
