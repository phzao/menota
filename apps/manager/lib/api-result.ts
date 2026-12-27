import { type Guard, isRecord } from './api-guards.ts';
import type { ValidationDetail } from './api-types';

export const PANEL_FAILURE = {
  API_UNREACHABLE: 'api_unreachable',
  API_TIMEOUT: 'api_timeout',
  CREDENTIAL_UNAVAILABLE: 'panel_credential_unavailable',
  CREDENTIAL_UNREADABLE: 'panel_credential_unreadable',
  MISCONFIGURED: 'panel_misconfigured',
  UNEXPECTED_RESPONSE: 'unexpected_response',
} as const;

export type PanelFailure = (typeof PANEL_FAILURE)[keyof typeof PANEL_FAILURE];

export interface ApiFailureResult {
  ok: false;
  status: number;
  error: string;
  details: ValidationDetail[];
  operationId?: string;
}

export type ApiResult<T> = { ok: true; data: T } | ApiFailureResult;

const OPERATION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STATUS = 0;
const FILE_MISSING = 'ENOENT';
const TIMEOUT_NAME = 'TimeoutError';
const TIMEOUT_CODES = new Set([
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
]);
const SAFE_CODE = /^[A-Za-z0-9_]{1,60}$/;

function failure(
  status: number,
  error: string,
  details: ValidationDetail[] = [],
  operationId?: string,
): ApiFailureResult {
  return {
    ok: false,
    status,
    error,
    details,
    ...(operationId ? { operationId } : {}),
  };
}

function detailsOf(body: Record<string, unknown>): ValidationDetail[] {
  return Array.isArray(body.details)
    ? body.details.filter(
        (detail): detail is ValidationDetail =>
          isRecord(detail) &&
          typeof detail.path === 'string' &&
          typeof detail.code === 'string',
      )
    : [];
}

function operationIdOf(body: Record<string, unknown>): string | undefined {
  const { operationId } = body;
  return typeof operationId === 'string' && OPERATION_ID.test(operationId)
    ? operationId
    : undefined;
}

function errorCode(error: unknown): string | null {
  return isRecord(error) && typeof error.code === 'string' ? error.code : null;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function causeOf(error: unknown): unknown {
  return error instanceof Error ? error.cause : undefined;
}

export function panelFailure(error: PanelFailure): ApiFailureResult {
  return failure(NO_STATUS, error);
}

export function credentialFailure(error: unknown): PanelFailure {
  return errorCode(error) === FILE_MISSING
    ? PANEL_FAILURE.CREDENTIAL_UNAVAILABLE
    : PANEL_FAILURE.CREDENTIAL_UNREADABLE;
}

export function transportFailure(error: unknown): PanelFailure {
  const timedOut =
    errorName(error) === TIMEOUT_NAME ||
    TIMEOUT_CODES.has(errorCode(causeOf(error)) ?? '');
  return timedOut ? PANEL_FAILURE.API_TIMEOUT : PANEL_FAILURE.API_UNREACHABLE;
}

// Messages may carry addresses or content, so only the class and the code go
// to the log.
export function safeErrorLabel(error: unknown): string {
  const code = errorCode(error) ?? errorCode(causeOf(error));
  return [errorName(error), code]
    .filter((part): part is string => part !== null && SAFE_CODE.test(part))
    .join('/');
}

export async function errorResult(
  response: Response,
): Promise<ApiFailureResult> {
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) && typeof body.error === 'string'
    ? failure(response.status, body.error, detailsOf(body), operationIdOf(body))
    : failure(response.status, PANEL_FAILURE.UNEXPECTED_RESPONSE);
}

export async function dataResult<T>(
  response: Response,
  isExpected: Guard<T>,
): Promise<ApiResult<T>> {
  if (!response.ok) return errorResult(response);

  // An empty body, as in a 204, also ends here as an unexpected response.
  const data: unknown = await response.json().catch(() => undefined);
  return isExpected(data)
    ? { ok: true, data }
    : failure(response.status, PANEL_FAILURE.UNEXPECTED_RESPONSE);
}

export async function emptyResult(
  response: Response,
): Promise<ApiResult<void>> {
  return response.ok ? { ok: true, data: undefined } : errorResult(response);
}
