import type { MtlsResponse } from './mtls-client.port';

export interface GovernmentResponse {
  status: number;
  body: unknown;
  malformed: boolean;
}

export interface GovernmentErrorSummary {
  code?: string;
  message?: string;
}

const GOVERNMENT_CODE_PATTERN = /^[A-Z0-9_-]{1,60}$/;
const CODE_FIELDS = ['codigo', 'Codigo'] as const;
const ERROR_OBJECT_FIELDS = ['erro', 'Erro'] as const;
const ERROR_LIST_FIELDS = ['erros', 'Erros'] as const;

const SUMMARY_ERROR_FIELDS = ['erro', 'erros', 'errors', 'Erros'] as const;
const SUMMARY_CODE_FIELDS = ['codigo', 'code', 'Code', 'Codigo'] as const;
const SUMMARY_MESSAGE_FIELDS = [
  'descricao',
  'mensagem',
  'message',
  'detail',
  'title',
  'Description',
] as const;
const MAX_SUMMARY_CODE_LENGTH = 60;
const MAX_SUMMARY_MESSAGE_LENGTH = 300;
const CONTROL_CHARACTERS = /[\r\n\t]/g;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toGovernmentResponse(
  response: MtlsResponse,
): GovernmentResponse {
  const text = response.body.toString('utf8');
  if (!text) return { status: response.status, body: null, malformed: false };

  try {
    const body: unknown = JSON.parse(text);
    return { status: response.status, body, malformed: false };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { status: response.status, body: null, malformed: true };
  }
}

export function governmentCode(body: unknown): string | null {
  if (!isRecord(body)) return null;

  const topLevel = codeIn(body);
  if (topLevel) return topLevel;

  for (const field of ERROR_OBJECT_FIELDS) {
    const error = body[field];
    if (isRecord(error)) return codeIn(error);
  }

  for (const field of ERROR_LIST_FIELDS) {
    const list = body[field];
    if (Array.isArray(list) && isRecord(list[0])) return codeIn(list[0]);
  }

  return null;
}

export function governmentErrorSummary(
  body: unknown,
): GovernmentErrorSummary | undefined {
  const root: unknown = Array.isArray(body) ? body[0] : body;
  if (!isRecord(root)) return undefined;

  const errors = firstDefined(root, SUMMARY_ERROR_FIELDS);
  const first: unknown = Array.isArray(errors) ? errors[0] : errors;
  const detail = isRecord(first) ? first : root;

  const code = summaryCode(firstDefined(detail, SUMMARY_CODE_FIELDS));
  const message = summaryMessage(
    typeof first === 'string'
      ? first
      : firstDefined(detail, SUMMARY_MESSAGE_FIELDS),
  );

  return code || message ? { code, message } : undefined;
}

function codeIn(record: Record<string, unknown>): string | null {
  for (const field of CODE_FIELDS) {
    const value = record[field];
    if (typeof value === 'string' && GOVERNMENT_CODE_PATTERN.test(value)) {
      return value;
    }
  }
  return null;
}

function firstDefined(
  record: Record<string, unknown>,
  fields: readonly string[],
): unknown {
  for (const field of fields) {
    const value = record[field];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function summaryCode(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  return String(value).slice(0, MAX_SUMMARY_CODE_LENGTH);
}

function summaryMessage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value
    .replace(CONTROL_CHARACTERS, ' ')
    .slice(0, MAX_SUMMARY_MESSAGE_LENGTH);
}
