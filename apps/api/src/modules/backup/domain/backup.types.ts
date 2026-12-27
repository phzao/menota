import { DomainError } from '@shared/errors/domain-error';
import type { NumberingDecision } from '@shared/settings/store/restore.repository';

export const BACKUP_FILE = {
  DATABASE: 'database.dump',
  SECRETS: 'secrets.json',
  CERTIFICATE: 'certificate.pfx',
} as const;

export const MANUAL_BACKUP_ERROR = {
  MANAGED_BY_ENVIRONMENT: 'settings_managed_by_environment',
  NOT_AUTHORIZED: 'missing_permission',
  INSTALLATION_NOT_EMPTY: 'installation_not_empty',
  FOREIGN_TABLES: 'database_has_other_tables',
  SAFETY_BACKUP_FAILED: 'restore_safety_backup_failed',
  BACKUP_INCOMPLETE: 'backup_incomplete',
  EXPORT_INCOMPLETE: 'backup_export_incomplete',
  CERTIFICATE_UNUSABLE: 'backup_certificate_unusable',
  BACKUP_TOO_NEW: 'backup_newer_than_installation',
  DATABASE_TOOL_FAILED: 'backup_database_tool_failed',
  DATABASE_TOOL_VERSION: 'backup_database_tool_version',
  DATABASE_BUSY: 'restore_database_busy',
  SETTINGS_CHANGED: 'backup_settings_changed',
  RESTORE_FAILED: 'restore_failed',
  SERIES_INVALID: 'series_invalid',
  SERIES_IN_USE: 'series_in_use',
  SERIES_HAS_PENDING: 'series_has_pending_operations',
  CONFIRMATION_REQUIRED: 'confirmation_required',
} as const;

export type ManualBackupErrorCode =
  (typeof MANUAL_BACKUP_ERROR)[keyof typeof MANUAL_BACKUP_ERROR];

export class ManualBackupError extends DomainError<ManualBackupErrorCode> {
  constructor(code: ManualBackupErrorCode) {
    super(code);
  }
}

export interface ExportedBackup {
  fileName: string;
  data: Buffer;
}

export interface RestoreSummary {
  backupCreatedAt: string;
  normalizedOperations: number;
  normalizedEvents: number;
  certificateMissing: boolean;
  restartScheduled: boolean;
}

export interface NumberingRequest {
  decision: NumberingDecision;
  series?: string;
  confirmed: boolean;
}
