import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '../errors/data-integrity.error';

export const DISCARDED_STATE = 'discarded';

export const DISCARD_REASON = {
  ORIGINAL_CANCELLED: 'original_cancelled',
  CERTIFICATE_CHANGED: 'certificate_changed',
  ALLOCATION_DISCARDED: 'allocation_discarded',
  SIGNED_DISCARDED: 'signed_discarded',
  CANCELLATION_DISCARDED: 'cancellation_discarded',
  REPLACEMENT_SUPERSEDED: 'replacement_superseded',
  ORIGINAL_REPLACED: 'original_replaced',
} as const;

export type DiscardReason =
  (typeof DISCARD_REASON)[keyof typeof DISCARD_REASON];

export const DISCARD_REASONS: readonly DiscardReason[] =
  Object.values(DISCARD_REASON);

export function allowsTransmission(
  transmitCertificateDigest: string | null,
  currentDigest: string,
): boolean {
  return (
    transmitCertificateDigest === null ||
    transmitCertificateDigest === currentDigest
  );
}

export function toDiscardReason(value: string | null): DiscardReason | null {
  if (value === null) return null;
  const reason = DISCARD_REASONS.find((candidate) => candidate === value);
  if (!reason) {
    throw new DataIntegrityError(
      DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_DISCARD_REASON,
    );
  }
  return reason;
}
