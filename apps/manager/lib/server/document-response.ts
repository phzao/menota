import 'server-only';

import { errorMessage } from '../messages';

import { operationDocument } from './operations-api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAD_REQUEST = 400;
const BAD_GATEWAY = 502;
const FORWARDED_HEADERS = ['content-type', 'content-disposition'];

function plain(status: number, text: string): Response {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function documentResponse(
  id: string,
  kind: 'danfse' | 'xml',
): Promise<Response> {
  if (!UUID.test(id)) return plain(BAD_REQUEST, errorMessage('not_found'));

  const upstream = await operationDocument(id, kind);
  if (!(upstream instanceof Response)) {
    return plain(BAD_GATEWAY, errorMessage(upstream.error));
  }
  if (!upstream.ok) {
    const body: unknown = await upstream.json().catch(() => null);
    const code =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : 'unexpected_response';
    return plain(upstream.status, errorMessage(code));
  }

  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
