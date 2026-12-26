import { HttpStatus } from '@nestjs/common';

import type { ArchiveErrorCode } from '@shared/backup/manual-archive';
import { ArchiveError } from '@shared/backup/manual-archive';
import type { HttpStatusByCode } from '@shared/http/domain-error.http';
import { domainErrorToHttp } from '@shared/http/domain-error.http';
import { settingsErrorToHttp } from '@shared/http/settings-error.http';
import { SettingsError } from '@shared/settings/nfse-settings.port';

import type { ManualBackupErrorCode } from '../domain/backup.types';
import { ManualBackupError } from '../domain/backup.types';

const BACKUP_STATUS: HttpStatusByCode<ManualBackupErrorCode> = {
  settings_managed_by_environment: HttpStatus.CONFLICT,
  missing_permission: HttpStatus.FORBIDDEN,
  installation_not_empty: HttpStatus.CONFLICT,
  database_has_other_tables: HttpStatus.CONFLICT,
  restore_safety_backup_failed: HttpStatus.INTERNAL_SERVER_ERROR,
  backup_incomplete: HttpStatus.UNPROCESSABLE_ENTITY,
  backup_export_incomplete: HttpStatus.INTERNAL_SERVER_ERROR,
  backup_certificate_unusable: HttpStatus.CONFLICT,
  backup_newer_than_installation: HttpStatus.UNPROCESSABLE_ENTITY,
  backup_database_tool_failed: HttpStatus.INTERNAL_SERVER_ERROR,
  backup_database_tool_version: HttpStatus.CONFLICT,
  restore_database_busy: HttpStatus.SERVICE_UNAVAILABLE,
  backup_settings_changed: HttpStatus.CONFLICT,
  restore_failed: HttpStatus.INTERNAL_SERVER_ERROR,
  series_invalid: HttpStatus.UNPROCESSABLE_ENTITY,
  series_in_use: HttpStatus.CONFLICT,
  series_has_pending_operations: HttpStatus.CONFLICT,
  confirmation_required: HttpStatus.UNPROCESSABLE_ENTITY,
};

const ARCHIVE_STATUS: HttpStatusByCode<ArchiveErrorCode> = {
  backup_password_too_short: HttpStatus.UNPROCESSABLE_ENTITY,
  backup_cannot_open: HttpStatus.UNPROCESSABLE_ENTITY,
  backup_corrupted: HttpStatus.UNPROCESSABLE_ENTITY,
  backup_unsupported_format: HttpStatus.UNPROCESSABLE_ENTITY,
};

export function toHttpError(error: unknown): unknown {
  if (error instanceof SettingsError) return settingsErrorToHttp(error);
  if (error instanceof ManualBackupError)
    return domainErrorToHttp(error, BACKUP_STATUS);
  if (error instanceof ArchiveError)
    return domainErrorToHttp(error, ARCHIVE_STATUS);
  return error;
}
