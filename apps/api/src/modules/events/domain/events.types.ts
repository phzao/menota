import { z } from 'zod';

import {
  ACCEPTED_EVENT_STATE,
  CANCELLATION_EVENT_TYPE,
} from '@shared/fiscal/fiscal-codes';
import type { DiscardReason } from '@shared/operations/discard';
import { DISCARDED_STATE } from '@shared/operations/discard';

export const EVENT_TYPE = {
  CANCELLATION: CANCELLATION_EVENT_TYPE,
} as const;

export type EventType = (typeof EVENT_TYPE)[keyof typeof EVENT_TYPE];

export const CANCELLATION_REASON_CODES = ['1', '2', '9'] as const;

export const CANCELLATION_REASON_LIMIT = {
  MIN: 15,
  MAX: 255,
} as const;

export const cancelInputSchema = z.strictObject({
  reasonCode: z.enum(CANCELLATION_REASON_CODES),
  reason: z
    .string()
    .trim()
    .min(CANCELLATION_REASON_LIMIT.MIN)
    .max(CANCELLATION_REASON_LIMIT.MAX),
});

export type CancelInput = z.infer<typeof cancelInputSchema>;

export const EVENT_STATE = {
  PENDING: 'pending',
  SIGNED: 'signed',
  SUBMITTING: 'submitting',
  ACCEPTED: ACCEPTED_EVENT_STATE,
  UNCERTAIN: 'uncertain',
  NEEDS_ATTENTION: 'needs_attention',
  DISCARDED: DISCARDED_STATE,
} as const;

export type EventState = (typeof EVENT_STATE)[keyof typeof EVENT_STATE];

export const EVENT_STATES: readonly EventState[] = Object.values(EVENT_STATE);

export interface FiscalEvent {
  id: string;
  operationId: string;
  contributorId: string;
  apiKeyId: string;
  accessKey: string;
  requestHash: string;
  idempotencyKey: string;
  state: EventState;
  signedXml: string | null;
  signedXmlHash: string | null;
  transmitCertificateDigest: string | null;
  discardReason: DiscardReason | null;
  attemptNumber: number;
  reconciliationCount: number;
  eventXml: string | null;
  updatedAt: Date;
}

export interface EventView {
  id: string;
  operationId: string;
  state: EventState;
  type: EventType;
  reconciliationCount: number;
  discardReason: DiscardReason | null;
  signingCertificateDigest: string | null;
  updatedAt: string;
}

export function eventView(event: FiscalEvent): EventView {
  return {
    id: event.id,
    operationId: event.operationId,
    state: event.state,
    type: EVENT_TYPE.CANCELLATION,
    reconciliationCount: event.reconciliationCount,
    discardReason: event.discardReason,
    signingCertificateDigest: event.transmitCertificateDigest,
    updatedAt: event.updatedAt.toISOString(),
  };
}

export function isPendingSubmission(state: EventState): boolean {
  return state === EVENT_STATE.PENDING || state === EVENT_STATE.SIGNED;
}

export function isReconcilableEvent(state: EventState): boolean {
  return (
    state === EVENT_STATE.UNCERTAIN || state === EVENT_STATE.NEEDS_ATTENTION
  );
}
