import 'server-only';

import type { Guard } from '../api-guards';
import {
  type ApiFailureResult,
  type ApiResult,
  dataResult,
  emptyResult,
  PANEL_FAILURE,
  panelFailure,
  safeErrorLabel,
  transportFailure,
} from '../api-result';

import { panelServerConfig } from './config';
import { panelCredential } from './credential';

export type { ApiResult };

const REQUEST_TIMEOUT_MS = 300_000;
const BINARY_CONTENT_TYPE = 'application/octet-stream';

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  binaryBody?: Uint8Array<ArrayBuffer>;
  headers?: Record<string, string>;
  idempotencyKey?: string;
}

function requestHeaders(
  request: ApiRequest,
  credential: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    ...request.headers,
    Authorization: `Bearer ${credential}`,
  };
  if (request.body !== undefined) headers['Content-Type'] = 'application/json';
  if (request.binaryBody) headers['Content-Type'] = BINARY_CONTENT_TYPE;
  if (request.idempotencyKey)
    headers['Idempotency-Key'] = request.idempotencyKey;
  return headers;
}

export async function apiRaw(
  request: ApiRequest,
): Promise<Response | ApiFailureResult> {
  const { apiUrl } = panelServerConfig();
  if (!URL.canParse(request.path, apiUrl)) {
    return panelFailure(PANEL_FAILURE.MISCONFIGURED);
  }

  const credential = await panelCredential();
  if (!credential.ok) return panelFailure(credential.error);

  const body =
    request.binaryBody ??
    (request.body === undefined ? undefined : JSON.stringify(request.body));
  try {
    return await fetch(new URL(request.path, apiUrl), {
      method: request.method,
      headers: requestHeaders(request, credential.value),
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    console.error(`Panel request failed: ${safeErrorLabel(error)}`);
    return panelFailure(transportFailure(error));
  }
}

export async function api<T>(
  request: ApiRequest,
  isExpected: Guard<T>,
): Promise<ApiResult<T>> {
  const response = await apiRaw(request);
  return response instanceof Response
    ? dataResult(response, isExpected)
    : response;
}

export async function apiWithoutContent(
  request: ApiRequest,
): Promise<ApiResult<void>> {
  const response = await apiRaw(request);
  return response instanceof Response ? emptyResult(response) : response;
}
