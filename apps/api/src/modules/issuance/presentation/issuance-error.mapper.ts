import { HttpException, HttpStatus } from '@nestjs/common';

import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';

import { toIssuerProfileHttpError } from '@modules/issuer/presentation/issuer-profile-error.mapper';

import type { IssuanceErrorCode } from '../domain/issuance.types';
import { IssuanceError } from '../domain/issuance.types';

const STATUS_BY_CODE: HttpStatusByCode<IssuanceErrorCode> = {
  invalid_input: HttpStatus.BAD_REQUEST,
  document_invalid: HttpStatus.BAD_REQUEST,
  not_authorized: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  idempotency_conflict: HttpStatus.CONFLICT,
  operation_conflict: HttpStatus.CONFLICT,
  invalid_transition: HttpStatus.CONFLICT,
  certificate_changed: HttpStatus.CONFLICT,
  xml_unavailable: HttpStatus.CONFLICT,
  service_template_unavailable: HttpStatus.UNPROCESSABLE_ENTITY,
  service_template_changed: HttpStatus.CONFLICT,
  rejection_unconfirmed: HttpStatus.BAD_GATEWAY,
  authorization_unconfirmed: HttpStatus.BAD_GATEWAY,
  authorization_found: HttpStatus.CONFLICT,
  not_ready: HttpStatus.SERVICE_UNAVAILABLE,
};

export function toHttpError(error: unknown): unknown {
  if (!(error instanceof IssuanceError)) return toIssuerProfileHttpError(error);
  if (error.operationId === null) {
    return domainErrorToHttp(error, STATUS_BY_CODE);
  }

  return new HttpException(
    { error: error.code, operationId: error.operationId },
    STATUS_BY_CODE[error.code],
  );
}
