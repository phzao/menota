const REQUEST_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function issueRequestId(value: unknown): string | null {
  return typeof value === 'string' && REQUEST_ID.test(value) ? value : null;
}

export function issuePath(requestId: string): string {
  return `/emitir?requestId=${requestId}`;
}

export function issueIdempotencyKey(requestId: string): string {
  return `panel-${requestId}`;
}
