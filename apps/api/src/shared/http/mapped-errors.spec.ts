import { errorsMappedBy } from './mapped-errors';

describe('errorsMappedBy', () => {
  const known = new Error('known');
  const translated = new Error('translated');
  const mapped = errorsMappedBy((error) =>
    error === known ? translated : error,
  );

  it('returns the result', async () => {
    await expect(mapped(async () => 'done')).resolves.toBe('done');
  });

  it('translates what the mapper knows, thrown now or later', async () => {
    await expect(mapped(() => Promise.reject(known))).rejects.toBe(translated);
    await expect(
      mapped(() => {
        throw known;
      }),
    ).rejects.toBe(translated);
  });

  it('keeps an unknown error untouched', async () => {
    const unknown = new Error('unknown');
    await expect(mapped(() => Promise.reject(unknown))).rejects.toBe(unknown);
  });
});
