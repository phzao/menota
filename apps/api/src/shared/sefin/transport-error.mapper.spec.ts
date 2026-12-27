import { TransportError } from './mtls-client.port';
import { toTransportError } from './transport-error.mapper';

function errorWithCode(code: string): Error {
  return Object.assign(new Error(code), { code });
}

describe('toTransportError', () => {
  it.each([
    ['ABORT_ERR', 'timeout'],
    ['ETIMEDOUT', 'timeout'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls_validation_failed'],
    ['CERT_HAS_EXPIRED', 'tls_validation_failed'],
    ['ERR_SSL_TLSV1_ALERT_UNKNOWN_CA', 'certificate_rejected'],
    ['ECONNRESET', 'network_error'],
  ])('maps %s to %s', (code, reason) => {
    expect(toTransportError(errorWithCode(code)).code).toBe(reason);
  });

  it('keeps an existing transport error', () => {
    const error = new TransportError('response_too_large');

    expect(toTransportError(error)).toBe(error);
  });

  it('maps an abort to a timeout', () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';

    expect(toTransportError(abort).code).toBe('timeout');
  });
});
