import { HttpStatus } from '@nestjs/common';

import type { SettingsErrorCode } from '../settings/nfse-settings.port';
import { SettingsError } from '../settings/nfse-settings.port';

import type { HttpStatusByCode } from './domain-error.http';
import { domainErrorToHttp } from './domain-error.http';

const STATUS_BY_CODE: HttpStatusByCode<SettingsErrorCode> = {
  layout_unavailable: HttpStatus.SERVICE_UNAVAILABLE,
  revocation_unverified: HttpStatus.SERVICE_UNAVAILABLE,
  clock_out_of_sync: HttpStatus.SERVICE_UNAVAILABLE,
  environment_changed: HttpStatus.CONFLICT,
  production_disabled: HttpStatus.CONFLICT,
  settings_busy: HttpStatus.SERVICE_UNAVAILABLE,
  settings_lock_lost: HttpStatus.SERVICE_UNAVAILABLE,
  restore_in_progress: HttpStatus.SERVICE_UNAVAILABLE,
};

export function settingsErrorToHttp(error: unknown): unknown {
  return error instanceof SettingsError
    ? domainErrorToHttp(error, STATUS_BY_CODE)
    : error;
}
