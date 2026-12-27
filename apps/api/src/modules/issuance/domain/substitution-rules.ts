import type { ValidationDetail } from '@shared/errors/validation-details';
import {
  ACCEPTED_EVENT_STATE,
  PENDING_EVENT_STATES,
} from '@shared/fiscal/fiscal-codes';

import { ISSUANCE_STATE } from './issuance.types';

export const SUBSTITUTION_BLOCK = {
  IN_PROGRESS: 'substitution_in_progress',
  AUTHORIZED: 'substitution_authorized',
  UNCONFIRMED_REJECTION: 'manual_rejection_unconfirmed',
} as const;

export type SubstitutionBlockReason =
  (typeof SUBSTITUTION_BLOCK)[keyof typeof SUBSTITUTION_BLOCK];

export interface SubstitutionRecord {
  id: string;
  state: string;
  unconfirmedRejection: boolean;
}

export interface SubstitutionBlock {
  operationId: string;
  reason: SubstitutionBlockReason;
}

const SUBSTITUTION_PATH = 'substitution';

function blockReason(
  substitution: SubstitutionRecord,
): SubstitutionBlockReason | null {
  switch (substitution.state) {
    case ISSUANCE_STATE.DISCARDED:
      return null;
    case ISSUANCE_STATE.REJECTED:
      return substitution.unconfirmedRejection
        ? SUBSTITUTION_BLOCK.UNCONFIRMED_REJECTION
        : null;
    case ISSUANCE_STATE.AUTHORIZED:
      return SUBSTITUTION_BLOCK.AUTHORIZED;
    default:
      return SUBSTITUTION_BLOCK.IN_PROGRESS;
  }
}

// An authorized substitution stays final even if it is cancelled later.
export function substitutionBlock(
  substitutions: readonly SubstitutionRecord[],
): SubstitutionBlock | null {
  for (const substitution of substitutions) {
    const reason = blockReason(substitution);
    if (reason) return { operationId: substitution.id, reason };
  }
  return null;
}

export function substitutionBlockDetails(
  block: SubstitutionBlock,
): ValidationDetail[] {
  return [
    {
      path: SUBSTITUTION_PATH,
      code: block.reason,
      message: block.operationId,
    },
  ];
}

export const SUBSTITUTION_STATUS = {
  CONFLICT: 'conflict',
  AWAITING_CONFIRMATION: 'awaiting_confirmation',
  REPLACED: 'replaced',
  IN_PROGRESS: 'in_progress',
  FREE: 'free',
} as const;

export type SubstitutionStatus =
  (typeof SUBSTITUTION_STATUS)[keyof typeof SUBSTITUTION_STATUS];

export interface SubstitutionFacts extends SubstitutionRecord {
  cancellation: string | null;
}

const UNSENT_STATES: ReadonlySet<string> = new Set([
  ISSUANCE_STATE.ALLOCATED,
  ISSUANCE_STATE.SIGNED,
]);
const POSSIBLY_AUTHORIZED_STATES: ReadonlySet<string> = new Set([
  ISSUANCE_STATE.SUBMITTING,
  ISSUANCE_STATE.UNCERTAIN,
  ISSUANCE_STATE.NEEDS_ATTENTION,
]);
const UNSENT_EVENT_STATES: ReadonlySet<string> = new Set(['pending', 'signed']);

function isEffective(substitution: SubstitutionFacts): boolean {
  return (
    substitution.state === ISSUANCE_STATE.AUTHORIZED &&
    substitution.cancellation !== ACCEPTED_EVENT_STATE
  );
}

export function substitutionStatus(
  substitutions: readonly SubstitutionFacts[],
  originalCancellation: string | null,
): SubstitutionStatus {
  const effective = substitutions.filter(isEffective).length;
  const possible = substitutions.some(({ state }) =>
    POSSIBLY_AUTHORIZED_STATES.has(state),
  );
  const cancellationSent =
    originalCancellation !== null &&
    !UNSENT_EVENT_STATES.has(originalCancellation);

  if (effective > 1 || (effective > 0 && (possible || cancellationSent))) {
    return SUBSTITUTION_STATUS.CONFLICT;
  }
  if (
    substitutions.some(
      ({ state, unconfirmedRejection }) =>
        state === ISSUANCE_STATE.REJECTED && unconfirmedRejection,
    )
  ) {
    return SUBSTITUTION_STATUS.AWAITING_CONFIRMATION;
  }
  if (substitutions.some(({ state }) => state === ISSUANCE_STATE.AUTHORIZED)) {
    return SUBSTITUTION_STATUS.REPLACED;
  }

  const cancelling =
    originalCancellation !== null &&
    PENDING_EVENT_STATES.some((state) => state === originalCancellation);
  return cancelling ||
    possible ||
    substitutions.some(({ state }) => UNSENT_STATES.has(state))
    ? SUBSTITUTION_STATUS.IN_PROGRESS
    : SUBSTITUTION_STATUS.FREE;
}
