import { acceptsStoredRequestHash, originalRequestHash } from './request-hash';

describe('acceptsStoredRequestHash', () => {
  const hashes = { current: 'current', legacy: 'legacy' };

  it('accepts the current hash for new and existing records', () => {
    expect(
      acceptsStoredRequestHash({
        ...hashes,
        stored: 'current',
        existedBefore: false,
      }),
    ).toBe(true);
    expect(
      acceptsStoredRequestHash({
        ...hashes,
        stored: 'current',
        existedBefore: true,
      }),
    ).toBe(true);
  });

  it('accepts the legacy hash only for records that already existed', () => {
    expect(
      acceptsStoredRequestHash({
        ...hashes,
        stored: 'legacy',
        existedBefore: true,
      }),
    ).toBe(true);
    expect(
      acceptsStoredRequestHash({
        ...hashes,
        stored: 'legacy',
        existedBefore: false,
      }),
    ).toBe(false);
  });

  it('rejects any other hash', () => {
    expect(
      acceptsStoredRequestHash({
        ...hashes,
        stored: 'other',
        existedBefore: true,
      }),
    ).toBe(false);
  });
});

describe('originalRequestHash', () => {
  it('ignores the field order and absent fields', () => {
    const hash = originalRequestHash({ a: '1', b: { c: '2', d: ['3', '4'] } });

    expect(hash).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(
      originalRequestHash({
        b: { d: ['3', '4'], c: '2', e: undefined },
        a: '1',
      }),
    ).toBe(hash);
  });

  it.each([
    { a: '2', b: { c: '2', d: ['3', '4'] } },
    { a: '1', b: { c: '2', d: ['4', '3'] } },
    { a: '1' },
  ])('changes with the content of %j', (request) => {
    expect(originalRequestHash(request)).not.toBe(
      originalRequestHash({ a: '1', b: { c: '2', d: ['3', '4'] } }),
    );
  });
});
