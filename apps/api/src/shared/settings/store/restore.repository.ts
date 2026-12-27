export const RESTORE_REPOSITORY = 'RESTORE_REPOSITORY';

export const NUMBERING_DECISION = {
  NEW_SERIES: 'new_series',
  CONTINUE_SERIES: 'continue_series',
} as const;

export type NumberingDecision =
  (typeof NUMBERING_DECISION)[keyof typeof NUMBERING_DECISION];

export const RESET_OUTCOME = {
  RESET: 'reset',
  BLOCKED_BY_DEPENDENTS: 'blocked_by_dependents',
  IN_USE: 'in_use',
  BUSY: 'busy',
} as const;

export type ResetOutcome = (typeof RESET_OUTCOME)[keyof typeof RESET_OUTCOME];

export interface RestoreRecord {
  id: string;
  restoredAt: Date;
  backupCreatedAt: Date;
  numberingDecision: NumberingDecision | null;
  decidedSeries: string | null;
  decidedAt: Date | null;
}

export interface NormalizedCounts {
  operations: number;
  events: number;
}

export interface NumberingDecisionRecord {
  restoreId: string;
  decision: NumberingDecision;
  series: string;
  decidedBy: string;
  decidedAt: Date;
}

export interface InstallationUsage {
  fiscalActivity: boolean;
  issuerConfigured: boolean;
  certificateSaved: boolean;
  serviceTemplates: number;
  integrationKeys: number;
}

export function isInstallationUsed(usage: InstallationUsage): boolean {
  return (
    usage.fiscalActivity ||
    usage.issuerConfigured ||
    usage.certificateSaved ||
    usage.serviceTemplates > 0 ||
    usage.integrationKeys > 0
  );
}

export interface ResetOptions {
  requireEmpty: boolean;
}

export interface RestoreRepository {
  appliedMigrations(): Promise<number>;
  // Tables and views in the schemas of me-nota that belong to something else.
  foreignRelations(): Promise<string[]>;
  installationUsage(): Promise<InstallationUsage>;
  latest(): Promise<RestoreRecord | null>;
  record(backupCreatedAt: Date): Promise<void>;
  recordDecision(decision: NumberingDecisionRecord): Promise<void>;
  resetDatabase(options: ResetOptions): Promise<ResetOutcome>;
  normalizeUnfinished(): Promise<NormalizedCounts>;
  resetSettingsAfterRestore(): Promise<void>;
  renewConfigurationRevision(): Promise<void>;
  seriesUsed(series: string): Promise<boolean>;
  blockingInSeries(series: string): Promise<number>;
}
