import type { GovernmentResponse } from '@shared/sefin/government-response';
import type { SefinTarget } from '@shared/sefin/mtls-client.port';

export const NFSE_GATEWAY = 'NFSE_GATEWAY';

export type GatewayResponse = GovernmentResponse;

export interface NfseGateway {
  submitDps(target: SefinTarget, signedXml: string): Promise<GatewayResponse>;
  findDps(target: SefinTarget, dpsId: string): Promise<GatewayResponse>;
  retrieveNfse(
    target: SefinTarget,
    accessKey: string,
  ): Promise<GatewayResponse>;
}
