import type { IncomingHttpHeaders } from 'node:http';
import { Agent, request as httpsRequest } from 'node:https';

import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig, NfseEnvironment } from '@config/app-config';
import { resolveOfficialUrl } from '@config/nfse-endpoints';

import {
  CLOCK_MONITOR,
  ClockMonitor,
  clockSample,
  processingTimeFrom,
} from './clock';
import {
  GovernmentService,
  MtlsClient,
  MtlsRequest,
  MtlsResponse,
  TRANSPORT_FAILURE,
  TransportError,
} from './mtls-client.port';
import { toTransportError } from './transport-error.mapper';

const MAX_HEADER_BYTES = 16384;
const MAX_REQUEST_ID_LENGTH = 128;

@Injectable()
export class HttpsMtlsClient implements MtlsClient {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK_MONITOR) private readonly clock: ClockMonitor,
  ) {}

  async send(request: MtlsRequest): Promise<MtlsResponse> {
    const agent = new Agent({
      pfx: request.credential.pfx,
      passphrase: request.credential.passphrase,
      rejectUnauthorized: true,
      keepAlive: false,
      maxSockets: 1,
    });

    const sentAt = new Date();
    try {
      const response = await this.perform(request, agent);
      this.measureClock(sentAt, new Date(), response.body);
      return response;
    } finally {
      agent.destroy();
    }
  }

  private measureClock(sentAt: Date, receivedAt: Date, body: Buffer): void {
    const serverAt = processingTimeFrom(body);
    const sample = serverAt ? clockSample(sentAt, receivedAt, serverAt) : null;
    if (sample) this.clock.record(sample);
  }

  private perform(request: MtlsRequest, agent: Agent): Promise<MtlsResponse> {
    const baseUrl = this.baseUrl(request.service, request.environment);
    const url = new URL(request.path, baseUrl);
    const { timeoutMs, maxResponseBytes } = this.config.nfse;

    return new Promise<MtlsResponse>((resolve, reject) => {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), timeoutMs);

      const fail = (error: unknown): void => {
        clearTimeout(timer);
        reject(toTransportError(error));
      };

      const outgoing = httpsRequest(
        url,
        {
          method: request.method,
          agent,
          signal: abort.signal,
          rejectUnauthorized: true,
          maxHeaderSize: MAX_HEADER_BYTES,
          headers: this.headers(request),
        },
        (incoming) => {
          const chunks: Buffer[] = [];
          let size = 0;

          incoming.on('data', (chunk: Buffer) => {
            size += chunk.length;

            if (size > maxResponseBytes) {
              outgoing.destroy(
                new TransportError(TRANSPORT_FAILURE.RESPONSE_TOO_LARGE),
              );
              return;
            }

            chunks.push(chunk);
          });

          incoming.on('end', () => {
            clearTimeout(timer);
            resolve({
              status: incoming.statusCode ?? 0,
              body: Buffer.concat(chunks),
              governmentRequestId: this.requestId(incoming.headers),
            });
          });

          incoming.on('error', fail);
        },
      );

      outgoing.on('error', fail);
      outgoing.end(request.jsonBody);
    });
  }

  private baseUrl(
    service: GovernmentService,
    environment: NfseEnvironment,
  ): URL {
    if (environment !== this.config.nfse.environment) {
      return resolveOfficialUrl({ environment, service, override: undefined });
    }

    return service === 'sefin'
      ? this.config.nfse.sefinBaseUrl
      : this.config.nfse.parametersBaseUrl;
  }

  private headers(request: MtlsRequest): Record<string, string | number> {
    if (request.jsonBody === undefined) return { Accept: 'application/json' };

    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(request.jsonBody),
    };
  }

  private requestId(headers: IncomingHttpHeaders): string | null {
    const value = headers['x-request-id'];

    return typeof value === 'string'
      ? value.slice(0, MAX_REQUEST_ID_LENGTH)
      : null;
  }
}
