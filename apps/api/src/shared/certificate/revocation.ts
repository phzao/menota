import type { X509Certificate } from 'node:crypto';

import type { CertificateRevocationList } from './crl';
import { isCurrent, isRevoked, isSignedBy } from './crl';

export const REVOCATION_POLICY = {
  REFRESH_INTERVAL_MS: 24 * 60 * 60 * 1000,
  RETRY_INTERVAL_MS: 15 * 60 * 1000,
} as const;

export const REVOCATION_STATUS = {
  UNCHECKED: 'unchecked',
  GOOD: 'good',
  REVOKED: 'revoked',
  STALE: 'stale',
} as const;

export type RevocationStatus =
  (typeof REVOCATION_STATUS)[keyof typeof REVOCATION_STATUS];

export const REVOCATION_FAILURE = {
  NO_DISTRIBUTION_POINT: 'no_distribution_point',
  UNAVAILABLE: 'unavailable',
  INVALID_LIST: 'invalid_list',
} as const;

export type RevocationFailure =
  (typeof REVOCATION_FAILURE)[keyof typeof REVOCATION_FAILURE];

export interface RevocationTarget {
  digest: string;
  certificate: X509Certificate;
  issuer: X509Certificate;
}

export interface RevocationRecord {
  digest: string;
  revoked: boolean;
  thisUpdate: Date;
  nextUpdate: Date;
  checkedAt: Date;
}

export interface RevocationState {
  record: RevocationRecord | null;
  lastAttemptAt: Date | null;
  lastFailure: RevocationFailure | null;
}

export interface RevocationAssessment {
  status: RevocationStatus;
  checkedAt: string | null;
  nextUpdate: string | null;
  lastFailure: RevocationFailure | null;
}

export const EMPTY_REVOCATION_STATE: RevocationState = {
  record: null,
  lastAttemptAt: null,
  lastFailure: null,
};

export function revocationRecord(
  crl: CertificateRevocationList,
  target: RevocationTarget,
  at: Date,
): RevocationRecord | null {
  if (!crl.nextUpdate || !isSignedBy(crl, target.issuer)) return null;
  if (!isCurrent(crl, at)) return null;

  return {
    digest: target.digest,
    revoked: isRevoked(crl, target.certificate),
    thisUpdate: crl.thisUpdate,
    nextUpdate: crl.nextUpdate,
    checkedAt: at,
  };
}

function statusOf(
  record: RevocationRecord | null,
  digest: string,
  at: Date,
): RevocationStatus {
  if (!record || record.digest !== digest) return REVOCATION_STATUS.UNCHECKED;
  if (record.revoked) return REVOCATION_STATUS.REVOKED;
  if (at.getTime() >= record.nextUpdate.getTime()) {
    return REVOCATION_STATUS.STALE;
  }
  return REVOCATION_STATUS.GOOD;
}

export function assessRevocation(
  state: RevocationState,
  digest: string,
  at: Date,
): RevocationAssessment {
  const record = state.record?.digest === digest ? state.record : null;
  return {
    status: statusOf(record, digest, at),
    checkedAt: record?.checkedAt.toISOString() ?? null,
    nextUpdate: record?.nextUpdate.toISOString() ?? null,
    lastFailure: state.lastFailure,
  };
}

export function allowsProduction(assessment: RevocationAssessment): boolean {
  return assessment.status === REVOCATION_STATUS.GOOD;
}

export function isRevokedAssessment(assessment: RevocationAssessment): boolean {
  return assessment.status === REVOCATION_STATUS.REVOKED;
}

export function nextRefreshDelay(
  state: RevocationState,
  digest: string,
  at: Date,
): number {
  const record = state.record?.digest === digest ? state.record : null;
  if (!record || state.lastFailure) {
    const retryAt =
      (state.lastAttemptAt?.getTime() ?? at.getTime()) +
      REVOCATION_POLICY.RETRY_INTERVAL_MS;
    const dueByRecord = record
      ? Math.min(retryAt, record.nextUpdate.getTime())
      : retryAt;
    return Math.max(0, dueByRecord - at.getTime());
  }

  const dueAt = Math.min(
    record.checkedAt.getTime() + REVOCATION_POLICY.REFRESH_INTERVAL_MS,
    record.nextUpdate.getTime(),
  );
  return Math.max(0, dueAt - at.getTime());
}

interface SerializedRecord {
  digest: string;
  revoked: boolean;
  thisUpdate: string;
  nextUpdate: string;
  checkedAt: string;
}

interface SerializedState {
  record: SerializedRecord | null;
  lastAttemptAt: string | null;
  lastFailure: RevocationFailure | null;
}

const REVOCATION_FAILURES: readonly string[] =
  Object.values(REVOCATION_FAILURE);

function isRecordLike(value: unknown): value is SerializedRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.digest === 'string' &&
    typeof record.revoked === 'boolean' &&
    typeof record.thisUpdate === 'string' &&
    typeof record.nextUpdate === 'string' &&
    typeof record.checkedAt === 'string'
  );
}

export function serializeRevocationState(
  state: RevocationState,
): SerializedState {
  const record = state.record;
  return {
    record: record
      ? {
          digest: record.digest,
          revoked: record.revoked,
          thisUpdate: record.thisUpdate.toISOString(),
          nextUpdate: record.nextUpdate.toISOString(),
          checkedAt: record.checkedAt.toISOString(),
        }
      : null,
    lastAttemptAt: state.lastAttemptAt?.toISOString() ?? null,
    lastFailure: state.lastFailure,
  };
}

export function deserializeRevocationState(stored: unknown): RevocationState {
  if (typeof stored !== 'object' || stored === null) {
    return EMPTY_REVOCATION_STATE;
  }
  const value = stored as Record<string, unknown>;
  const record = isRecordLike(value.record) ? value.record : null;
  const lastFailure = REVOCATION_FAILURES.find(
    (failure) => failure === value.lastFailure,
  );
  return {
    record: record
      ? {
          digest: record.digest,
          revoked: record.revoked,
          thisUpdate: new Date(record.thisUpdate),
          nextUpdate: new Date(record.nextUpdate),
          checkedAt: new Date(record.checkedAt),
        }
      : null,
    lastAttemptAt:
      typeof value.lastAttemptAt === 'string'
        ? new Date(value.lastAttemptAt)
        : null,
    lastFailure: (lastFailure as RevocationFailure | undefined) ?? null,
  };
}
