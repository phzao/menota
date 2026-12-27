import { Inject, Injectable } from '@nestjs/common';

import { gzipBase64 } from '@shared/compression/gzip-base64';
import { toGovernmentResponse } from '@shared/sefin/government-response';
import {
  MTLS_CLIENT,
  MtlsClient,
  SefinTarget,
} from '@shared/sefin/mtls-client.port';

import { EVENT_TYPE } from '../domain/events.types';
import {
  EventGateway,
  EventGatewayResponse,
} from '../domain/ports/event.gateway';

const FIRST_EVENT_SEQUENCE = 1;

function eventsPath(accessKey: string): string {
  return `nfse/${encodeURIComponent(accessKey)}/eventos`;
}

function cancellationPath(accessKey: string): string {
  return `${eventsPath(accessKey)}/${EVENT_TYPE.CANCELLATION}/${FIRST_EVENT_SEQUENCE}`;
}

@Injectable()
export class SefinEventGateway implements EventGateway {
  constructor(@Inject(MTLS_CLIENT) private readonly client: MtlsClient) {}

  async register(
    target: SefinTarget,
    accessKey: string,
    signedXml: string,
  ): Promise<EventGatewayResponse> {
    const response = await this.client.send({
      ...target,
      service: 'sefin',
      method: 'POST',
      path: eventsPath(accessKey),
      jsonBody: JSON.stringify({
        pedidoRegistroEventoXmlGZipB64: gzipBase64(signedXml),
      }),
    });

    return toGovernmentResponse(response);
  }

  async find(
    target: SefinTarget,
    accessKey: string,
  ): Promise<EventGatewayResponse> {
    const response = await this.client.send({
      ...target,
      service: 'sefin',
      method: 'GET',
      path: cancellationPath(accessKey),
    });

    return toGovernmentResponse(response);
  }
}
