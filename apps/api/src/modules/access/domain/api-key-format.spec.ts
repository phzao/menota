import {
  computeSecretMac,
  formatApiKey,
  parseApiKey,
  secretMacMatches,
} from './api-key-format';

const keyId = '8bd12788-61e6-4594-91fc-904179aff9eb';
const secret = 'a'.repeat(64);

describe('API key format', () => {
  it('round-trips a formatted key', () => {
    expect(parseApiKey(formatApiKey({ keyId, secret }))).toEqual({
      keyId,
      secret,
    });
  });

  it.each([
    '',
    'nfse_wrong',
    `other_${keyId}_${secret}`,
    `nfse_${keyId}_short`,
  ])('rejects %s', (raw) => {
    expect(parseApiKey(raw)).toBeNull();
  });

  it('rejects oversized input before matching', () => {
    expect(parseApiKey('n'.repeat(300))).toBeNull();
  });
});

describe('secret MAC', () => {
  const serverSecret = 's'.repeat(32);

  it('matches the same secret', () => {
    const mac = computeSecretMac(secret, serverSecret);

    expect(secretMacMatches(computeSecretMac(secret, serverSecret), mac)).toBe(
      true,
    );
  });

  it('does not match another secret', () => {
    const mac = computeSecretMac(secret, serverSecret);

    expect(
      secretMacMatches(computeSecretMac('b'.repeat(64), serverSecret), mac),
    ).toBe(false);
  });

  it('does not match a value of a different length', () => {
    expect(secretMacMatches('00', 'ffff')).toBe(false);
  });
});
