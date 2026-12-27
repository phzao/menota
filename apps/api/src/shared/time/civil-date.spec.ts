import { isCivilDate, startsWithCivilDate } from './civil-date';

describe('civil dates', () => {
  it.each(['2026-02-28', '2028-02-29', '2026-12-31'])('accepts %s', (date) => {
    expect(isCivilDate(date)).toBe(true);
  });

  it.each([
    '2026-02-29',
    '2026-02-31',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-1-1',
    '2026-02-28T00:00:00Z',
    '',
  ])('rejects %j', (date) => {
    expect(isCivilDate(date)).toBe(false);
  });

  it('checks the date of a timestamp as written', () => {
    expect(startsWithCivilDate('2026-12-31T23:59:59-03:00')).toBe(true);
    expect(startsWithCivilDate('2026-02-30T10:00:00-03:00')).toBe(false);
  });
});
