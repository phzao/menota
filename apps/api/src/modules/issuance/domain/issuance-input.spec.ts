import { issuanceInputSchema } from './issuance.types';

const validInput = {
  contributorId: '8bd12788-61e6-4594-91fc-904179aff9eb',
  environment: 'restricted',
  municipalityCode: '4205407',
  contributor: {
    cnpj: '12345678000190',
    simpleNationalOption: '3',
    specialRegime: '0',
    simpleNationalTaxRegime: '1',
  },
  series: '1',
  issuedAt: '2026-12-07T12:00:00-03:00',
  competenceDate: '2026-12-07',
  service: {
    providedAtMunicipalityCode: '4205407',
    nationalTaxCode: '010101',
    description: 'Software consulting',
  },
  values: {
    serviceAmount: '100.00',
    issTaxation: '1',
    issWithheld: '1',
    totalTaxPercentage: '6.00',
  },
};

describe('issuance request', () => {
  it('requires contributor identity', () => {
    expect(issuanceInputSchema.safeParse({}).success).toBe(false);
  });

  it('accepts a valid request without a DPS number', () => {
    expect(issuanceInputSchema.safeParse(validInput).success).toBe(true);
  });

  it('never accepts DPS number controlled by API clients', () => {
    expect(
      issuanceInputSchema.safeParse({ ...validInput, number: '1' }).success,
    ).toBe(false);
  });

  it('leaves tax rules to issuableForDps, after the idempotency lookup', () => {
    const { totalTaxPercentage: _percentage, ...values } = validInput.values;
    const oldMeEppRequest = {
      ...validInput,
      values: { ...values, totalTaxIndicator: '0' },
    };
    const bothTaxFields = {
      ...validInput,
      values: { ...validInput.values, totalTaxIndicator: '0' },
    };

    expect(issuanceInputSchema.safeParse(oldMeEppRequest).success).toBe(true);
    expect(issuanceInputSchema.safeParse(bothTaxFields).success).toBe(true);
  });

  it('still validates the structure of each field', () => {
    const invalid = {
      ...validInput,
      values: { ...validInput.values, totalTaxPercentage: 'six' },
    };
    expect(issuanceInputSchema.safeParse(invalid).success).toBe(false);
  });
});
