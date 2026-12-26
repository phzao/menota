import type { IssuanceInput } from '@modules/issuance/domain/issuance.types';

import type { IssuerProfile } from './issuer.types';
import { isSameIssuer, normalizeIssuance } from './issuer-rules';

const issuer: IssuerProfile = {
  document: { type: 'cnpj', value: '12345678000195' },
  municipalityCode: '4205407',
  municipalRegistration: null,
  simpleNationalOption: '1',
  specialRegime: '0',
  simpleNationalTaxRegime: null,
};

const operation: IssuanceInput = {
  contributorId: '00000000-0000-4000-8000-000000000001',
  environment: 'restricted',
  series: '1',
  issuedAt: '2026-12-07T12:00:00-03:00',
  competenceDate: '2026-12-07',
  applicationVersion: 'test',
  service: {
    providedAtMunicipalityCode: '4205407',
    nationalTaxCode: '010101',
    description: 'Synthetic service',
  },
  values: {
    serviceAmount: '100.00',
    issTaxation: '1',
    issWithheld: '1',
    totalTaxIndicator: '0',
  },
};

describe('issuer normalization', () => {
  it('resolves issuer fields when legacy fields are absent', () => {
    const normalized = normalizeIssuance(operation, issuer);
    expect(normalized.municipalityCode).toBe('4205407');
    expect(normalized.contributor.cnpj).toBe('12345678000195');
  });

  it('normalizes matching old and new requests identically', () => {
    const previous = {
      ...operation,
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12345678000195',
        simpleNationalOption: '1' as const,
        specialRegime: '0' as const,
      },
    };
    expect(normalizeIssuance(previous, issuer)).toEqual(
      normalizeIssuance(operation, issuer),
    );
  });

  it('fails closed on disagreement before allocation', () => {
    expect(() =>
      normalizeIssuance({ ...operation, municipalityCode: '4202305' }, issuer),
    ).toThrow();
  });
});

describe('isSameIssuer', () => {
  it('compares document type and value', () => {
    expect(
      isSameIssuer({ type: 'cnpj', value: '12345678000195' }, issuer),
    ).toBe(true);
    expect(isSameIssuer({ type: 'cpf', value: '12345678000195' }, issuer)).toBe(
      false,
    );
    expect(
      isSameIssuer({ type: 'cnpj', value: '98765432000198' }, issuer),
    ).toBe(false);
  });
});
