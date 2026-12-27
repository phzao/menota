import type { NfseEnvironment } from '@config/app-config';

export const CONNECTIVITY_SERVICE = 'CONNECTIVITY_SERVICE';

export const PROBE_DPS_ID = `DPS${'0'.repeat(42)}`;

export type ConnectivityTarget = 'sefin' | 'municipality';

export type ConnectivityDiagnostic =
  | 'authenticated_response'
  | 'access_denied'
  | 'request_rejected'
  | 'government_unavailable'
  | 'unexpected_response'
  | 'certificate_invalid'
  | 'certificate_expired'
  | 'certificate_holder_unverified'
  | 'certificate_key_mismatch'
  | 'certificate_revoked'
  | 'certificate_usage_not_allowed'
  | 'certificate_chain_untrusted'
  | 'trust_store_invalid'
  | 'tls_validation_failed'
  | 'network_error'
  | 'timeout'
  | 'configuration_error';

export interface ProbeResult {
  service: ConnectivityTarget;
  environment: NfseEnvironment;
  diagnostic: ConnectivityDiagnostic;
  httpStatus?: number;
  certificateAccepted: boolean;
  issuanceAuthorized: false;
  governmentRequestId?: string;
  governmentError?: { code?: string; message?: string };
  governmentResponse?: {
    format: 'empty' | 'json' | 'text';
    bytes: number;
    fields?: string[];
  };
}

export interface ConnectivityProber {
  probeSefin(
    dpsId: string,
    environment?: NfseEnvironment,
  ): Promise<ProbeResult>;
  probeMunicipality(ibgeCode: string): Promise<ProbeResult>;
}
