import { dpsInputSchema } from './dps.types';

describe('NT 004 DPS input validation', () => {
  const input = {
    environment: 'production',
    municipalityCode: '4205407',
    contributor: {
      cnpj: '12345678000195',
      simpleNationalOption: '1',
      specialRegime: '0',
    },
    series: '1',
    number: '2',
    issuedAt: '2026-12-05T12:30:00-03:00',
    competenceDate: '2026-12-05',
    service: {
      providedAtMunicipalityCode: '4205407',
      nationalTaxCode: '010101',
      description: 'Software services',
    },
    values: {
      serviceAmount: '100.00',
      issTaxation: '1',
      issWithheld: '1',
      totalTaxIndicator: '0',
    },
  };

  it('accepts an explicit indicator and the XSD-compatible timestamp format', () => {
    expect(dpsInputSchema.safeParse(input).success).toBe(true);
  });

  it('rejects fractional seconds because the pinned XSD does not accept them', () => {
    expect(
      dpsInputSchema.safeParse({
        ...input,
        issuedAt: '2026-12-05T12:30:00.123-03:00',
      }).success,
    ).toBe(false);
  });

  it.each([
    ['cnpj', '11222333000181', '11222333000181'],
    ['cnpj', '12ABC34501DE35', '12ABC34501DE35'],
    ['cnpj', ' 12abc34501de35 ', '12ABC34501DE35'],
    ['cpf', '52998224725', '52998224725'],
  ])('accepts the taker %s %j', (type, value, stored) => {
    const parsed = dpsInputSchema.parse({
      ...input,
      taker: { [type]: value, name: 'Synthetic taker' },
    });

    expect(parsed.taker).toEqual({ [type]: stored, name: 'Synthetic taker' });
  });

  it.each([
    ['cnpj', '12ABC34501DE36'],
    ['cnpj', '11222333000182'],
    ['cnpj', '52998224725'],
    ['cpf', '52998224726'],
    ['cpf', '11222333000181'],
  ])('rejects the taker %s %j', (type, value) => {
    expect(
      dpsInputSchema.safeParse({
        ...input,
        taker: { [type]: value, name: 'Synthetic taker' },
      }).success,
    ).toBe(false);
  });

  it('rejects dates that do not exist', () => {
    for (const dates of [
      { competenceDate: '2026-02-31' },
      { competenceDate: '2026-02-29' },
      { issuedAt: '2026-02-30T10:00:00-03:00' },
    ]) {
      expect(dpsInputSchema.safeParse({ ...input, ...dates }).success).toBe(
        false,
      );
    }
    expect(
      dpsInputSchema.safeParse({ ...input, competenceDate: '2028-02-29' })
        .success,
    ).toBe(true);
  });

  it('rejects tax-total alternatives supplied simultaneously', () => {
    expect(
      dpsInputSchema.safeParse({
        ...input,
        contributor: {
          ...input.contributor,
          simpleNationalOption: '3',
          simpleNationalTaxRegime: '1',
        },
        values: { ...input.values, totalTaxPercentage: '6.00' },
      }).success,
    ).toBe(false);
  });
});
