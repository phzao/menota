import { randomBytes } from 'node:crypto';

import { open, seal } from './secret-box';

const CONTEXT = 'certificate-password';

describe('secret box', () => {
  const key = randomBytes(32);

  it('opens what it sealed', () => {
    expect(open(seal('pfx password', key, CONTEXT), key, CONTEXT)).toBe(
      'pfx password',
    );
  });

  it('uses a new nonce each time', () => {
    expect(seal('same', key, CONTEXT)).not.toBe(seal('same', key, CONTEXT));
  });

  it('refuses another key, another context or a changed value', () => {
    const sealed = seal('pfx password', key, CONTEXT);
    const parts = sealed.split('.');
    const changed = [...parts.slice(0, 3), `${parts[3]?.slice(0, -2)}AA`].join(
      '.',
    );

    expect(() => open(sealed, randomBytes(32), CONTEXT)).toThrow(
      expect.objectContaining({ code: 'secret_box_cannot_open' }),
    );
    expect(() => open(sealed, key, 'other')).toThrow(
      expect.objectContaining({ code: 'secret_box_cannot_open' }),
    );
    expect(() => open(changed, key, CONTEXT)).toThrow(
      expect.objectContaining({ code: 'secret_box_cannot_open' }),
    );
  });

  it('requires a 256-bit key', () => {
    expect(() => seal('x', randomBytes(16), CONTEXT)).toThrow(
      expect.objectContaining({ code: 'secret_box_invalid_key' }),
    );
  });
});
