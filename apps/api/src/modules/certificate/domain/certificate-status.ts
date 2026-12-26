import { X509Certificate } from 'node:crypto';

import type { NfseEnvironment } from '@config/app-config';

import type {
  CertificateErrorCode,
  CertificateMaterial,
} from '@shared/certificate/certificate.port';
import { expiresWithin } from '@shared/certificate/certificate-checks';
import type { RevocationAssessment } from '@shared/certificate/revocation';

import type { ConnectivityDiagnostic } from '@modules/connectivity/domain/connectivity.types';

export const CERTIFICATE_WARNING = {
  EXPIRES_SOON: 'expires_soon',
} as const;

export type CertificateWarning =
  (typeof CERTIFICATE_WARNING)[keyof typeof CERTIFICATE_WARNING];

export interface CertificateDetails {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  digest: string;
  warnings: CertificateWarning[];
}

export interface CertificateStatusView {
  environment: NfseEnvironment;
  valid: boolean;
  problem: CertificateErrorCode | null;
  certificate: CertificateDetails | null;
  revocation: RevocationAssessment | null;
  issuerAuthorized: boolean;
}

export interface SefinCheckView {
  environment: NfseEnvironment;
  accepted: boolean;
  diagnostic: ConnectivityDiagnostic;
}

const NAME_LINE_BREAK = /\n/g;

function oneLine(name: string): string {
  return name.replace(NAME_LINE_BREAK, ', ');
}

export function describeCertificate(
  material: CertificateMaterial,
  at: Date,
): CertificateDetails {
  const certificate = new X509Certificate(material.certificatePem);
  return {
    subject: oneLine(certificate.subject),
    issuer: oneLine(certificate.issuer),
    validFrom: new Date(certificate.validFrom).toISOString(),
    validTo: new Date(certificate.validTo).toISOString(),
    digest: material.digest,
    warnings: expiresWithin(certificate, at)
      ? [CERTIFICATE_WARNING.EXPIRES_SOON]
      : [],
  };
}
