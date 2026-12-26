import type { CertificateErrorCode } from '@shared/certificate/certificate.port';
import {
  HTTP_STATUS,
  isAccessDeniedStatus,
  isServerErrorStatus,
  isSuccessStatus,
} from '@shared/http/http-status';
import type { TransportFailure } from '@shared/sefin/mtls-client.port';

import type { ConnectivityDiagnostic } from './connectivity.types';

const REJECTED_REQUEST_STATUSES: ReadonlySet<number> = new Set([
  HTTP_STATUS.BAD_REQUEST,
  HTTP_STATUS.UNPROCESSABLE_ENTITY,
  HTTP_STATUS.TOO_MANY_REQUESTS,
]);

export function diagnoseHttpStatus(status: number): ConnectivityDiagnostic {
  if (isAccessDeniedStatus(status)) return 'access_denied';
  if (isServerErrorStatus(status)) return 'government_unavailable';
  if (REJECTED_REQUEST_STATUSES.has(status)) return 'request_rejected';

  const reachedService =
    isSuccessStatus(status) || status === HTTP_STATUS.NOT_FOUND;
  return reachedService ? 'authenticated_response' : 'unexpected_response';
}

export function diagnoseCertificateError(
  code: CertificateErrorCode,
): ConnectivityDiagnostic {
  return code;
}

export function diagnoseTransportFailure(
  reason: TransportFailure,
): ConnectivityDiagnostic {
  switch (reason) {
    case 'certificate_rejected':
      return 'certificate_invalid';
    case 'response_too_large':
      return 'unexpected_response';
    default:
      return reason;
  }
}
