import { NUMBERING_DECISION } from '@shared/settings/store/restore.repository';

import {
  backupFileName,
  numberingProblem,
  previousSecretsFile,
  restoredMigrationsSupported,
  restoreTargetProblem,
  targetSeries,
} from './backup-rules';

const facts = {
  currentSeries: '1',
  requestedSeriesUsed: false,
  blockingInCurrentSeries: 0,
};

describe('numbering decision after a restore', () => {
  it('needs an explicit confirmation', () => {
    expect(
      numberingProblem(
        {
          decision: NUMBERING_DECISION.NEW_SERIES,
          series: '2',
          confirmed: false,
        },
        facts,
      ),
    ).toBe('confirmation_required');
  });

  it('accepts a new series never used here', () => {
    const request = {
      decision: NUMBERING_DECISION.NEW_SERIES,
      series: '2',
      confirmed: true,
    };
    expect(numberingProblem(request, facts)).toBeNull();
    expect(targetSeries(request, '1')).toBe('2');
  });

  it.each(['', '0', '01', '123456', 'A'])('refuses the series %p', (series) => {
    expect(
      numberingProblem(
        { decision: NUMBERING_DECISION.NEW_SERIES, series, confirmed: true },
        facts,
      ),
    ).toBe('series_invalid');
  });

  it('refuses a series already used in this installation', () => {
    expect(
      numberingProblem(
        {
          decision: NUMBERING_DECISION.NEW_SERIES,
          series: '2',
          confirmed: true,
        },
        { ...facts, requestedSeriesUsed: true },
      ),
    ).toBe('series_in_use');
  });

  it('continues the current series only without pending operations in it', () => {
    const request = {
      decision: NUMBERING_DECISION.CONTINUE_SERIES,
      confirmed: true,
    };
    expect(numberingProblem(request, facts)).toBeNull();
    expect(targetSeries(request, '3')).toBe('3');
    expect(
      numberingProblem(request, { ...facts, blockingInCurrentSeries: 1 }),
    ).toBe('series_has_pending_operations');
  });
});

describe('backup helpers', () => {
  it('names the file by its UTC creation time', () => {
    expect(backupFileName(new Date('2026-12-25T13:05:09.000Z'))).toBe(
      'me-nota-backup-20261225-130509.menota',
    );
  });

  it('refuses a backup with migrations this version does not know', () => {
    expect(restoredMigrationsSupported(8, 8)).toBe(true);
    expect(restoredMigrationsSupported(9, 8)).toBe(false);
  });
});

describe('restore target', () => {
  const empty = {
    fiscalActivity: false,
    issuerConfigured: false,
    certificateSaved: false,
    serviceTemplates: 0,
    integrationKeys: 0,
  };

  it('accepts only an installation with nothing configured', () => {
    expect(restoreTargetProblem(empty, [])).toBeNull();
  });

  it.each([
    { fiscalActivity: true },
    { issuerConfigured: true },
    { certificateSaved: true },
    { serviceTemplates: 1 },
    { integrationKeys: 1 },
  ])('refuses an installation in use: %p', (usage) => {
    expect(restoreTargetProblem({ ...empty, ...usage }, [])).toBe(
      'installation_not_empty',
    );
  });

  it('refuses a database that holds tables of another application', () => {
    expect(restoreTargetProblem(empty, ['customers'])).toBe(
      'database_has_other_tables',
    );
  });
});

describe('recovery of the pre-restore copy', () => {
  it('keeps the key next to the name of the dump it opens', () => {
    expect(
      previousSecretsFile('pre-restore-2026-12-25T14-28-40-527Z.dump.enc'),
    ).toBe('pre-restore-2026-12-25T14-28-40-527Z.secrets.json');
  });
});
