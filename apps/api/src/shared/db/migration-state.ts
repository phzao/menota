export const MIGRATIONS_SCHEMA = 'drizzle';
export const MIGRATIONS_TABLE = '__drizzle_migrations';

export const MIGRATION_OUTCOME = {
  APPLIED: 'applied',
  BASELINE_REQUIRED: 'baseline_required',
} as const;

export type MigrationOutcome =
  (typeof MIGRATION_OUTCOME)[keyof typeof MIGRATION_OUTCOME];

export interface DatabaseMigrationState {
  hasApplicationTables: boolean;
  appliedMigrations: number;
}

export const BASELINE_REQUIRED_MESSAGE =
  'The database has me-nota tables but no migration history (it was created with db:push). ' +
  'Nothing was changed. Run db:baseline once to register the existing schema, then start again.';

export function requiresBaseline(state: DatabaseMigrationState): boolean {
  return state.hasApplicationTables && state.appliedMigrations === 0;
}

export const BASELINE_STATUS = {
  ALREADY_VERSIONED: 'already_versioned',
  EMPTY_DATABASE: 'empty_database',
  COMPARE: 'compare',
} as const;

export type BaselineStep =
  (typeof BASELINE_STATUS)[keyof typeof BASELINE_STATUS];

export function baselineStep(state: DatabaseMigrationState): BaselineStep {
  if (state.appliedMigrations > 0) return BASELINE_STATUS.ALREADY_VERSIONED;
  if (!state.hasApplicationTables) return BASELINE_STATUS.EMPTY_DATABASE;
  return BASELINE_STATUS.COMPARE;
}
