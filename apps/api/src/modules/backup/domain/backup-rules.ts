import { BACKUP_POLICY } from '@shared/db/backup/backup-policy';
import type { InstallationUsage } from '@shared/settings/store/restore.repository';
import {
  isInstallationUsed,
  NUMBERING_DECISION,
} from '@shared/settings/store/restore.repository';

import type { ManualBackupErrorCode, NumberingRequest } from './backup.types';
import { MANUAL_BACKUP_ERROR } from './backup.types';

const SERIES_PATTERN = /^[1-9]\d{0,4}$/;
const FILE_NAME_PREFIX = 'me-nota-backup';
const FILE_EXTENSION = '.menota';
const COMPACT_TIMESTAMP_LENGTH = 15;

export interface NumberingFacts {
  currentSeries: string;
  requestedSeriesUsed: boolean;
  blockingInCurrentSeries: number;
}

export function targetSeries(
  request: NumberingRequest,
  currentSeries: string,
): string {
  return request.decision === NUMBERING_DECISION.NEW_SERIES
    ? (request.series ?? '')
    : currentSeries;
}

export function numberingProblem(
  request: NumberingRequest,
  facts: NumberingFacts,
): ManualBackupErrorCode | null {
  if (!request.confirmed) return MANUAL_BACKUP_ERROR.CONFIRMATION_REQUIRED;
  if (request.decision === NUMBERING_DECISION.CONTINUE_SERIES) {
    return facts.blockingInCurrentSeries > 0
      ? MANUAL_BACKUP_ERROR.SERIES_HAS_PENDING
      : null;
  }
  if (!request.series || !SERIES_PATTERN.test(request.series)) {
    return MANUAL_BACKUP_ERROR.SERIES_INVALID;
  }
  return facts.requestedSeriesUsed ? MANUAL_BACKUP_ERROR.SERIES_IN_USE : null;
}

export function backupFileName(createdAt: Date): string {
  const compact = createdAt
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, COMPACT_TIMESTAMP_LENGTH);
  return `${FILE_NAME_PREFIX}-${compact}${FILE_EXTENSION}`;
}

export function restoredMigrationsSupported(
  appliedInBackup: number,
  knownByInstallation: number,
): boolean {
  return appliedInBackup <= knownByInstallation;
}

export function restoreTargetProblem(
  usage: InstallationUsage,
  otherTables: readonly string[],
): ManualBackupErrorCode | null {
  if (otherTables.length > 0) return MANUAL_BACKUP_ERROR.FOREIGN_TABLES;
  return isInstallationUsed(usage)
    ? MANUAL_BACKUP_ERROR.INSTALLATION_NOT_EMPTY
    : null;
}

const PREVIOUS_SECRETS_SUFFIX = '.secrets.json';

export function previousSecretsFile(dumpFileName: string): string {
  const base = dumpFileName.endsWith(BACKUP_POLICY.FILE_SUFFIX)
    ? dumpFileName.slice(0, -BACKUP_POLICY.FILE_SUFFIX.length)
    : dumpFileName;
  return `${base}${PREVIOUS_SECRETS_SUFFIX}`;
}
