import { CertificateError } from '../certificate/certificate.port';

import { TransportError } from './mtls-client.port';

export type GovernmentUnavailableError = TransportError | CertificateError;

export function isGovernmentUnavailable(
  error: unknown,
): error is GovernmentUnavailableError {
  return error instanceof TransportError || error instanceof CertificateError;
}

export function unavailabilityReason(
  error: GovernmentUnavailableError,
): string {
  return error.code;
}
