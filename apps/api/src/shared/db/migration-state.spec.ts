import {
  BASELINE_STATUS,
  baselineStep,
  requiresBaseline,
} from './migration-state';

describe('requiresBaseline', () => {
  it('migrates an empty database', () => {
    expect(
      requiresBaseline({ hasApplicationTables: false, appliedMigrations: 0 }),
    ).toBe(false);
  });

  it('migrates a database that already has migration history', () => {
    expect(
      requiresBaseline({ hasApplicationTables: true, appliedMigrations: 2 }),
    ).toBe(false);
  });

  it('refuses a database created with db:push', () => {
    expect(
      requiresBaseline({ hasApplicationTables: true, appliedMigrations: 0 }),
    ).toBe(true);
  });
});

describe('baselineStep', () => {
  it('does nothing when the history exists', () => {
    expect(
      baselineStep({ hasApplicationTables: true, appliedMigrations: 1 }),
    ).toBe(BASELINE_STATUS.ALREADY_VERSIONED);
  });

  it('does nothing on an empty database', () => {
    expect(
      baselineStep({ hasApplicationTables: false, appliedMigrations: 0 }),
    ).toBe(BASELINE_STATUS.EMPTY_DATABASE);
  });

  it('compares a database created with db:push', () => {
    expect(
      baselineStep({ hasApplicationTables: true, appliedMigrations: 0 }),
    ).toBe(BASELINE_STATUS.COMPARE);
  });
});
