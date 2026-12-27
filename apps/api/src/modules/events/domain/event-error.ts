import { DomainError } from '@shared/errors/domain-error';
import type { ValidationDetail } from '@shared/errors/validation-details';

export const EVENT_ERROR = {
  CANCELLATION_UNCONFIRMED: 'cancellation_unconfirmed',
  NOT_FOUND: 'not_found',
  NOT_AUTHORIZED: 'not_authorized',
  INVALID_INPUT: 'invalid_input',
  IDEMPOTENCY_CONFLICT: 'idempotency_conflict',
  OPERATION_CONFLICT: 'operation_conflict',
  DOCUMENT_INVALID: 'document_invalid',
  NOT_READY: 'not_ready',
  CERTIFICATE_CHANGED: 'certificate_changed',
  INVALID_TRANSITION: 'invalid_transition',
} as const;

export type EventErrorCode = (typeof EVENT_ERROR)[keyof typeof EVENT_ERROR];

export class EventError extends DomainError<EventErrorCode> {
  constructor(code: EventErrorCode, details?: readonly ValidationDetail[]) {
    super(code, details);
  }
}
