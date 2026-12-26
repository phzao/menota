import { HttpStatus } from '@nestjs/common';

import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';
import { settingsErrorToHttp } from '@shared/http/settings-error.http';
import { SettingsError } from '@shared/settings/nfse-settings.port';

import type { SettingsManagementErrorCode } from '../domain/settings.types';
import { SettingsManagementError } from '../domain/settings.types';

const STATUS_BY_CODE: HttpStatusByCode<SettingsManagementErrorCode> = {
  settings_managed_by_environment: HttpStatus.CONFLICT,
  issuer_not_configured: HttpStatus.CONFLICT,
  issuer_document_locked: HttpStatus.CONFLICT,
  invalid_issuer_profile: HttpStatus.UNPROCESSABLE_ENTITY,
  certificate_rejected: HttpStatus.UNPROCESSABLE_ENTITY,
  invalid_certificate_file: HttpStatus.UNPROCESSABLE_ENTITY,
  certificate_not_stored: HttpStatus.INTERNAL_SERVER_ERROR,
  missing_permission: HttpStatus.FORBIDDEN,
  production_confirmation_mismatch: HttpStatus.UNPROCESSABLE_ENTITY,
  production_not_ready: HttpStatus.CONFLICT,
  api_key_not_found: HttpStatus.NOT_FOUND,
  invalid_document: HttpStatus.UNPROCESSABLE_ENTITY,
};

export function toHttpError(error: unknown): unknown {
  if (error instanceof SettingsError) return settingsErrorToHttp(error);
  return error instanceof SettingsManagementError
    ? domainErrorToHttp(error, STATUS_BY_CODE)
    : error;
}
