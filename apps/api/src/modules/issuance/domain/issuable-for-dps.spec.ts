import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';
import { normalizeIssuance } from '@modules/issuer/domain/issuer-rules';

import { ISSUANCE_ERROR, issuanceInputSchema } from './issuance.types';
import { hashNormalizedIssuance, issuableForDps } from './operation-rules';

const meEppIssuer: IssuerProfile = {
  document: { type: 'cnpj', value: '12345678000195' },
  municipalityCode: '4205407',
  municipalRegistration: null,
  simpleNationalOption: '3',
  specialRegime: '0',
  simpleNationalTaxRegime: '1',
};

const input = issuanceInputSchema.parse({
  contributorId: '00000000-0000-4000-8000-000000000001',
  environment: 'restricted',
  series: '1',
  issuedAt: '2026-12-07T12:00:00-03:00',
  competenceDate: '2026-12-07',
  applicationVersion: 'nfse-api-0.1',
  service: {
    providedAtMunicipalityCode: '4205407',
    nationalTaxCode: '010101',
    description: 'Synthetic service',
  },
  values: {
    serviceAmount: '100.00',
    issTaxation: '1',
    issWithheld: '1',
    totalTaxPercentage: '6.00',
  },
});

describe('issuableForDps', () => {
  it('keeps the normalized issuance hash stable', () => {
    const normalized = issuableForDps(normalizeIssuance(input, meEppIssuer));
    expect(hashNormalizedIssuance(normalized)).toBe(
      '0f25362835ac11105824dc68f6d9885a2963f57bb34dccb7af5ad4f37c7a4245',
    );
  });

  it('rejects the total-tax indicator for an ME/EPP issuer before allocation (E0712)', () => {
    const withIndicator = {
      ...input,
      values: {
        serviceAmount: '100.00',
        issTaxation: '1' as const,
        issWithheld: '1' as const,
        totalTaxIndicator: '0' as const,
      },
    };

    expect(() =>
      issuableForDps(normalizeIssuance(withIndicator, meEppIssuer)),
    ).toThrow(ISSUANCE_ERROR.INVALID_INPUT);
  });

  it('returns the validation details of the rejected fields', () => {
    const bothTaxFields = {
      ...input,
      values: { ...input.values, totalTaxIndicator: '0' as const },
    };

    expect(() =>
      issuableForDps(normalizeIssuance(bothTaxFields, meEppIssuer)),
    ).toThrow(
      expect.objectContaining({
        code: ISSUANCE_ERROR.INVALID_INPUT,
        details: expect.arrayContaining([
          expect.objectContaining({ path: 'values' }),
        ]),
      }),
    );
  });
});
