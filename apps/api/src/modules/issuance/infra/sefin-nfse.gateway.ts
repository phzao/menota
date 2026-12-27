import { Inject, Injectable } from '@nestjs/common';

import { gzipBase64 } from '@shared/compression/gzip-base64';
import { dpsIdForPath } from '@shared/fiscal/fiscal-codes';
import { toGovernmentResponse } from '@shared/sefin/government-response';
import {
  MTLS_CLIENT,
  MtlsClient,
  SefinTarget,
} from '@shared/sefin/mtls-client.port';

import { GatewayResponse, NfseGateway } from '../domain/ports/nfse.gateway';

const SEFIN_PATH = {
  ISSUE: 'nfse',
  dps: (dpsId: string) => `dps/${encodeURIComponent(dpsIdForPath(dpsId))}`,
  nfse: (accessKey: string) => `nfse/${encodeURIComponent(accessKey)}`,
} as const;

@Injectable()
export class SefinNfseGateway implements NfseGateway {
  constructor(@Inject(MTLS_CLIENT) private readonly client: MtlsClient) {}

  async submitDps(
    target: SefinTarget,
    signedXml: string,
  ): Promise<GatewayResponse> {
    const response = await this.client.send({
      ...target,
      service: 'sefin',
      method: 'POST',
      path: SEFIN_PATH.ISSUE,
      jsonBody: JSON.stringify({ dpsXmlGZipB64: gzipBase64(signedXml) }),
    });

    return toGovernmentResponse(response);
  }

  async findDps(target: SefinTarget, dpsId: string): Promise<GatewayResponse> {
    const response = await this.client.send({
      ...target,
      service: 'sefin',
      method: 'GET',
      path: SEFIN_PATH.dps(dpsId),
    });

    return toGovernmentResponse(response);
  }

  async retrieveNfse(
    target: SefinTarget,
    accessKey: string,
  ): Promise<GatewayResponse> {
    const response = await this.client.send({
      ...target,
      service: 'sefin',
      method: 'GET',
      path: SEFIN_PATH.nfse(accessKey),
    });

    return toGovernmentResponse(response);
  }
}
