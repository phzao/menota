import {
  ISSUER_PROFILE_PROBLEM,
  validateIssuerProfile,
} from './issuer-profile-input';

const base = {
  document: '12345678000195',
  municipalityCode: '4205407',
  simpleNationalOption: '1',
  specialRegime: '0',
};

describe('validateIssuerProfile', () => {
  it('builds the profile of a complete company', () => {
    expect(validateIssuerProfile(base)).toEqual({
      problem: null,
      profile: {
        document: { type: 'cnpj', value: '12345678000195' },
        municipalityCode: '4205407',
        municipalRegistration: null,
        simpleNationalOption: '1',
        specialRegime: '0',
        simpleNationalTaxRegime: null,
      },
    });
  });

  it.each([
    [{ ...base, document: undefined }, ISSUER_PROFILE_PROBLEM.INCOMPLETE],
    [{ ...base, document: '123' }, ISSUER_PROFILE_PROBLEM.INVALID_DOCUMENT],
    [
      { ...base, municipalityCode: '42' },
      ISSUER_PROFILE_PROBLEM.INVALID_MUNICIPALITY,
    ],
    [{ ...base, specialRegime: 'x' }, ISSUER_PROFILE_PROBLEM.INVALID_REGIME],
    [
      { ...base, simpleNationalOption: '3' },
      ISSUER_PROFILE_PROBLEM.MISSING_SIMPLES_TAX_REGIME,
    ],
    [
      { ...base, document: '52998224725', simpleNationalOption: '2' },
      ISSUER_PROFILE_PROBLEM.CPF_WITH_SIMPLES,
    ],
  ])('reports %o', (input, problem) => {
    expect(validateIssuerProfile(input).problem).toBe(problem);
  });
});
