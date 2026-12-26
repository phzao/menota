export const LEASE_SAFETY_MARGIN_MS = 5000;

export const RECONCILIATION_POLICY = {
  maxAttempts: 12,
  maxAgeHours: 24,
  intervalMinutes: 5,
  minAnsweredLookups: 1,
} as const;

export type ReconciliationPolicy = typeof RECONCILIATION_POLICY;

export const RECONCILIATION_CLAIM = {
  CLAIMED: 'claimed',
  ATTENTION: 'attention',
  NOT_DUE: 'not_due',
} as const;

export type ReconciliationClaim =
  (typeof RECONCILIATION_CLAIM)[keyof typeof RECONCILIATION_CLAIM];

export function leaseDurationMs(httpTimeoutMs: number): number {
  return httpTimeoutMs + LEASE_SAFETY_MARGIN_MS;
}
