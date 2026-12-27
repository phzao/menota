export const BACKUP_POLICY = {
  KEEP: 3,
  SPACE_MARGIN: 2,
  FILE_PREFIX: 'pre-migration-',
  RESTORE_FILE_PREFIX: 'pre-restore-',
  FILE_SUFFIX: '.dump.enc',
} as const;

const TIMESTAMP_SEPARATORS = /[:.]/g;

export interface PendingMigrationState {
  hasApplicationTables: boolean;
  appliedMigrations: number;
  knownMigrations: number;
}

export function needsBackupBeforeMigrations(
  state: PendingMigrationState,
): boolean {
  return (
    state.hasApplicationTables &&
    state.appliedMigrations > 0 &&
    state.knownMigrations > state.appliedMigrations
  );
}

export function hasEnoughSpace(
  freeBytes: number,
  databaseBytes: number,
): boolean {
  return freeBytes >= databaseBytes * BACKUP_POLICY.SPACE_MARGIN;
}

export function backupFileName(
  at: Date,
  prefix: string = BACKUP_POLICY.FILE_PREFIX,
): string {
  const stamp = at.toISOString().replace(TIMESTAMP_SEPARATORS, '-');
  return `${prefix}${stamp}${BACKUP_POLICY.FILE_SUFFIX}`;
}

export function isBackupFile(name: string): boolean {
  return (
    name.startsWith(BACKUP_POLICY.FILE_PREFIX) &&
    name.endsWith(BACKUP_POLICY.FILE_SUFFIX)
  );
}

export function backupsToPrune(names: readonly string[]): string[] {
  return names.filter(isBackupFile).sort().reverse().slice(BACKUP_POLICY.KEEP);
}
