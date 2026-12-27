import { hasErrorCode, hasErrorName } from '../errors/error-code';

import { TRANSPORT_FAILURE, TransportError } from './mtls-client.port';

const TIMEOUT_CODES = new Set(['ABORT_ERR', 'ETIMEDOUT']);
const TLS_VALIDATION_CODES = new Set([
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
]);
const CERTIFICATE_REJECTED_CODES = new Set([
  'ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE',
  'ERR_SSL_TLSV1_ALERT_UNKNOWN_CA',
]);

export function toTransportError(error: unknown): TransportError {
  if (error instanceof TransportError) return error;

  if (hasErrorName(error, 'AbortError')) {
    return new TransportError(TRANSPORT_FAILURE.TIMEOUT);
  }

  if (!hasErrorCode(error)) {
    return new TransportError(TRANSPORT_FAILURE.NETWORK_ERROR);
  }

  if (TIMEOUT_CODES.has(error.code)) {
    return new TransportError(TRANSPORT_FAILURE.TIMEOUT);
  }

  if (TLS_VALIDATION_CODES.has(error.code) || error.code.startsWith('CERT_')) {
    return new TransportError(TRANSPORT_FAILURE.TLS_VALIDATION_FAILED);
  }

  if (CERTIFICATE_REJECTED_CODES.has(error.code)) {
    return new TransportError(TRANSPORT_FAILURE.CERTIFICATE_REJECTED);
  }

  return new TransportError(TRANSPORT_FAILURE.NETWORK_ERROR);
}
