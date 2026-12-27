import { HttpStatus } from '@nestjs/common';

import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';

import type { ServiceTemplateErrorCode } from '../domain/service-template.types';
import { ServiceTemplateError } from '../domain/service-template.types';

const STATUS_BY_CODE: HttpStatusByCode<ServiceTemplateErrorCode> = {
  service_template_not_found: HttpStatus.NOT_FOUND,
  service_template_name_taken: HttpStatus.CONFLICT,
  invalid_service_template: HttpStatus.UNPROCESSABLE_ENTITY,
  issuer_not_configured: HttpStatus.CONFLICT,
  settings_managed_by_environment: HttpStatus.CONFLICT,
};

export function toHttpError(error: unknown): unknown {
  return error instanceof ServiceTemplateError
    ? domainErrorToHttp(error, STATUS_BY_CODE)
    : error;
}
