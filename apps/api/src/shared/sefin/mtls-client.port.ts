import type { NfseEnvironment } from '@config/app-config';

import type { CertificateMaterial } from '../certificate/certificate.port';
import { DomainError } from '../errors/domain-error';

export const MTLS_CLIENT = 'MTLS_CLIENT';

export type GovernmentService = 'sefin' | 'parameters';

export type TlsCredential = Pick<CertificateMaterial, 'pfx' | 'passphrase'>;

export interface SefinTarget {
  environment: NfseEnvironment;
  credential: TlsCredential;
}

export interface MtlsRequest extends SefinTarget {
  service: GovernmentService;
  method: 'GET' | 'HEAD' | 'POST';
  path: string;
  jsonBody?: string;
}

export interface MtlsResponse {
  status: number;
  body: Buffer;
  governmentRequestId: string | null;
}

export const TRANSPORT_FAILURE = {
  TIMEOUT: 'timeout',
  TLS_VALIDATION_FAILED: 'tls_validation_failed',
  CERTIFICATE_REJECTED: 'certificate_rejected',
  NETWORK_ERROR: 'network_error',
  RESPONSE_TOO_LARGE: 'response_too_large',
} as const;

export type TransportFailure =
  (typeof TRANSPORT_FAILURE)[keyof typeof TRANSPORT_FAILURE];

export class TransportError extends DomainError<TransportFailure> {
  constructor(code: TransportFailure) {
    super(code);
  }
}

export interface MtlsClient {
  send(request: MtlsRequest): Promise<MtlsResponse>;
}
