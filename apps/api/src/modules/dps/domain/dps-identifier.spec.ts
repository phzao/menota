import { createDpsIdentifier } from './dps-identifier';

describe('DPS identifier', () => {
  it('preserves fixed-width fields for the official NT 004 numeric CNPJ profile', () => {
    const id = createDpsIdentifier({
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12345678000195',
        simpleNationalOption: '1',
        specialRegime: '0',
      },
      series: '7',
      number: '15',
    });
    expect(id).toBe('DPS420540721234567800019500007000000000000015');
    expect(id).toHaveLength(45);
  });
});

describe('CPF DPS identifier', () => {
  it('uses type 1 and zero-pads CPF to fourteen characters', () => {
    expect(
      createDpsIdentifier({
        municipalityCode: '4205407',
        contributor: {
          cpf: '52998224725',
          simpleNationalOption: '1',
          specialRegime: '0',
        },
        series: '1',
        number: '1',
      }),
    ).toBe('DPS420540710005299822472500001000000000000001');
  });
});
