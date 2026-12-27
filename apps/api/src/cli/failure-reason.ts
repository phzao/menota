const UNKNOWN_REASON = 'unknown error';

export function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return UNKNOWN_REASON;
  const cause = error.cause instanceof Error ? error.cause.message : null;
  const firstLine = error.message.split('\n')[0] ?? error.message;
  return cause ? `${firstLine} (${cause})` : firstLine;
}
