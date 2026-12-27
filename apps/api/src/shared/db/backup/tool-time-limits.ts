const MS_PER_MINUTE = 60_000;

export const TOOL_TIME_LIMIT_MS = {
  DUMP: 15 * MS_PER_MINUTE,
  RESTORE: 30 * MS_PER_MINUTE,
} as const;
