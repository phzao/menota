import { get as httpGet, IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';

import { Injectable } from '@nestjs/common';

import { DomainError } from '../errors/domain-error';

export const CRL_FETCHER = 'CRL_FETCHER';

export interface CrlFetcher {
  fetch(url: string): Promise<Buffer>;
}

export const CRL_FETCH_ERROR = {
  UNAVAILABLE: 'crl_unavailable',
} as const;

export type CrlFetchErrorCode =
  (typeof CRL_FETCH_ERROR)[keyof typeof CRL_FETCH_ERROR];

export class CrlFetchError extends DomainError<CrlFetchErrorCode> {
  constructor() {
    super(CRL_FETCH_ERROR.UNAVAILABLE);
  }
}

const TIMEOUT_MS = 30_000;
const MAX_CRL_BYTES = 64 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const HTTP_OK = 200;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([
  301, 302, 303, 307, 308,
]);
const HTTPS_PROTOCOL = 'https:';
const HTTP_PROTOCOLS: ReadonlySet<string> = new Set(['http:', HTTPS_PROTOCOL]);

function request(url: URL): Promise<IncomingMessage> {
  const get = url.protocol === HTTPS_PROTOCOL ? httpsGet : httpGet;
  return new Promise((resolve, reject) => {
    const outgoing = get(url, { timeout: TIMEOUT_MS }, resolve);
    outgoing.on('timeout', () => outgoing.destroy(new CrlFetchError()));
    outgoing.on('error', reject);
  });
}

function readBody(response: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    response.on('data', (chunk: Buffer) => {
      length += chunk.length;
      if (length > MAX_CRL_BYTES) {
        response.destroy(new CrlFetchError());
        return;
      }
      chunks.push(chunk);
    });
    response.on('end', () => resolve(Buffer.concat(chunks)));
    response.on('error', reject);
  });
}

@Injectable()
export class HttpCrlFetcher implements CrlFetcher {
  async fetch(url: string): Promise<Buffer> {
    let target = new URL(url);

    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      if (!HTTP_PROTOCOLS.has(target.protocol)) throw new CrlFetchError();

      const response = await request(target);
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (REDIRECT_STATUSES.has(status) && location) {
        response.resume();
        target = new URL(location, target);
        continue;
      }
      if (status !== HTTP_OK) {
        response.resume();
        throw new CrlFetchError();
      }
      return readBody(response);
    }

    throw new CrlFetchError();
  }
}
