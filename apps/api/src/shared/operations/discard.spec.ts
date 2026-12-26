import { allowsTransmission } from './discard';

describe('allowsTransmission', () => {
  it('allows documents signed before digests were recorded', () => {
    expect(allowsTransmission(null, 'current')).toBe(true);
  });

  it('allows the certificate that signed or was accepted', () => {
    expect(allowsTransmission('current', 'current')).toBe(true);
  });

  it('blocks a different certificate', () => {
    expect(allowsTransmission('previous', 'current')).toBe(false);
  });
});
