import { HttpStatus } from '@nestjs/common';

import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';

import type { IssuerProfileErrorCode } from '../domain/issuer.types';
import { IssuerProfileError } from '../domain/issuer.types';

const STATUS_BY_CODE: HttpStatusByCode<IssuerProfileErrorCode> = {
  not_configured: HttpStatus.SERVICE_UNAVAILABLE,
  mismatch: HttpStatus.UNPROCESSABLE_ENTITY,
};
export function toIssuerProfileHttpError(error: unknown): unknown {
  return error instanceof IssuerProfileError
    ? domainErrorToHttp(error, STATUS_BY_CODE)
    : error;
}
