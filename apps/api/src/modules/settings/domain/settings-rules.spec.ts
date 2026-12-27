import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import {
  clearsCertificate,
  decodeBase64,
  isDocumentChangeLocked,
  issuerDocumentChange,
} from './settings-rules';

const issuer = (value: string): IssuerProfile => ({
  document: { type: 'cnpj', value },
  municipalityCode: '4205407',
  municipalRegistration: null,
  simpleNationalOption: '1',
  specialRegime: '0',
  simpleNationalTaxRegime: null,
});

describe('issuer document lock', () => {
  it('allows the first company and edits that keep the document', () => {
    expect(issuerDocumentChange(null, issuer('11222333000181'))).toBe('first');
    expect(
      issuerDocumentChange(issuer('11222333000181'), issuer('11222333000181')),
    ).toBe('same');
    expect(isDocumentChangeLocked('same', true)).toBe(false);
  });

  it('locks another CPF/CNPJ after the first fiscal operation', () => {
    const change = issuerDocumentChange(
      issuer('11222333000181'),
      issuer('12345678000195'),
    );

    expect(change).toBe('changed');
    expect(isDocumentChangeLocked(change, true)).toBe(true);
    expect(isDocumentChangeLocked(change, false)).toBe(false);
    expect(clearsCertificate(change)).toBe(true);
  });
});

describe('decodeBase64', () => {
  it('decodes valid base64 and rejects anything else', () => {
    expect(decodeBase64('aGVsbG8=')?.toString()).toBe('hello');
    expect(decodeBase64('not base64!')).toBeNull();
    expect(decodeBase64('abc')).toBeNull();
  });
});
