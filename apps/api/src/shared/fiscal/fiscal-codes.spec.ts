import {
  AUTHORIZED_NFSE_ID_PATTERN,
  NFSE_ACCESS_KEY_PATTERN,
} from './fiscal-codes';

const ALPHANUMERIC_KEY =
  '420540722' + '12ABC34501DE35' + '0000000000000012612000' + '0ABC' + '7';

describe('NFS-e access key', () => {
  it('accepts the v1.02 alphanumeric format', () => {
    expect(NFSE_ACCESS_KEY_PATTERN.test(ALPHANUMERIC_KEY)).toBe(true);
    expect(AUTHORIZED_NFSE_ID_PATTERN.test(`NFS${ALPHANUMERIC_KEY}`)).toBe(
      true,
    );
  });

  it('keeps accepting the v1.01 numeric format', () => {
    expect(NFSE_ACCESS_KEY_PATTERN.test('4'.repeat(50))).toBe(true);
  });

  it('rejects letters outside the allowed positions and wrong lengths', () => {
    expect(NFSE_ACCESS_KEY_PATTERN.test(`A${'4'.repeat(49)}`)).toBe(false);
    expect(NFSE_ACCESS_KEY_PATTERN.test(`${'4'.repeat(49)}A`)).toBe(false);
    expect(NFSE_ACCESS_KEY_PATTERN.test('4'.repeat(49))).toBe(false);
    expect(NFSE_ACCESS_KEY_PATTERN.test(ALPHANUMERIC_KEY.toLowerCase())).toBe(
      false,
    );
  });
});
