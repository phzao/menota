import type { GovernmentResponse } from '@shared/sefin/government-response';
import type { SefinTarget } from '@shared/sefin/mtls-client.port';

export const EVENT_GATEWAY = 'EVENT_GATEWAY';

export type EventGatewayResponse = GovernmentResponse;

export interface EventGateway {
  register(
    target: SefinTarget,
    accessKey: string,
    signedXml: string,
  ): Promise<EventGatewayResponse>;
  find(target: SefinTarget, accessKey: string): Promise<EventGatewayResponse>;
}
