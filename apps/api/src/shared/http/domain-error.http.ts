import type { HttpStatus } from '@nestjs/common';
import { HttpException } from '@nestjs/common';

import type { DomainError } from '../errors/domain-error';

export type HttpStatusByCode<TCode extends string> = Readonly<
  Record<TCode, HttpStatus>
>;

export function domainErrorToHttp<TCode extends string>(
  error: DomainError<TCode>,
  statusByCode: HttpStatusByCode<TCode>,
): HttpException {
  const body =
    error.details === undefined
      ? { error: error.code }
      : { error: error.code, details: error.details };

  return new HttpException(body, statusByCode[error.code]);
}
