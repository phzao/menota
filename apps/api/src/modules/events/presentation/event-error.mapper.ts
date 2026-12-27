import { HttpStatus } from '@nestjs/common';

import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';

import { toHttpError as toIssuanceHttpError } from '@modules/issuance/presentation/issuance-error.mapper';

import type { EventErrorCode } from '../domain/event-error';
import { EventError } from '../domain/event-error';

const STATUS_BY_CODE: HttpStatusByCode<EventErrorCode> = {
  cancellation_unconfirmed: HttpStatus.BAD_GATEWAY,
  invalid_input: HttpStatus.BAD_REQUEST,
  document_invalid: HttpStatus.BAD_REQUEST,
  not_authorized: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  idempotency_conflict: HttpStatus.CONFLICT,
  operation_conflict: HttpStatus.CONFLICT,
  not_ready: HttpStatus.SERVICE_UNAVAILABLE,
  certificate_changed: HttpStatus.CONFLICT,
  invalid_transition: HttpStatus.CONFLICT,
};

export function toHttpError(error: unknown): unknown {
  return error instanceof EventError
    ? domainErrorToHttp(error, STATUS_BY_CODE)
    : toIssuanceHttpError(error);
}
