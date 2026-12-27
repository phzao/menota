import type { FederalDocument } from '@shared/fiscal/federal-document';
import {
  FEDERAL_DOCUMENT_TYPE,
  FederalDocumentError,
  parseFederalDocument,
} from '@shared/fiscal/federal-document';

import {
  DPS_PATTERN,
  SIMPLE_NATIONAL_OPTION,
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIME_CODES,
  SPECIAL_REGIME_CODES,
} from '@modules/dps/domain/dps.constants';

import type { IssuerProfile } from './issuer.types';

export interface IssuerProfileInput {
  document?: string;
  municipalityCode?: string;
  municipalRegistration?: string | null;
  simpleNationalOption?: string;
  specialRegime?: string;
  simpleNationalTaxRegime?: string | null;
}

export const ISSUER_PROFILE_PROBLEM = {
  INCOMPLETE:
    'Issuer profile requires document, municipality, Simples option and special regime',
  INVALID_DOCUMENT: 'NFSE_ISSUER_DOCUMENT is invalid',
  INVALID_MUNICIPALITY: 'Invalid issuer municipality code',
  INVALID_REGIME: 'Issuer tax regime is missing',
  CPF_WITH_SIMPLES: 'CPF issuer cannot use Simples Nacional settings',
  MISSING_SIMPLES_TAX_REGIME: 'Issuer Simples Nacional tax regime is required',
} as const;

export type IssuerProfileProblem =
  (typeof ISSUER_PROFILE_PROBLEM)[keyof typeof ISSUER_PROFILE_PROBLEM];

export type IssuerProfileValidation =
  | { profile: IssuerProfile; problem: null }
  | { profile: null; problem: IssuerProfileProblem };

function oneOf<T extends string>(
  values: readonly T[],
  value: string | null | undefined,
): T | null {
  return values.find((candidate) => candidate === value) ?? null;
}

function invalid(problem: IssuerProfileProblem): IssuerProfileValidation {
  return { profile: null, problem };
}

function validDocument(raw: string): FederalDocument | null {
  try {
    return parseFederalDocument(raw);
  } catch (error) {
    if (error instanceof FederalDocumentError) return null;
    throw error;
  }
}

export function validateIssuerProfile(
  input: IssuerProfileInput,
): IssuerProfileValidation {
  if (
    !input.document ||
    !input.municipalityCode ||
    !input.simpleNationalOption ||
    !input.specialRegime
  ) {
    return invalid(ISSUER_PROFILE_PROBLEM.INCOMPLETE);
  }

  const document = validDocument(input.document);
  if (!document) return invalid(ISSUER_PROFILE_PROBLEM.INVALID_DOCUMENT);

  if (!DPS_PATTERN.IBGE_CODE.test(input.municipalityCode)) {
    return invalid(ISSUER_PROFILE_PROBLEM.INVALID_MUNICIPALITY);
  }

  const simpleNationalOption = oneOf(
    SIMPLE_NATIONAL_OPTIONS,
    input.simpleNationalOption,
  );
  const specialRegime = oneOf(SPECIAL_REGIME_CODES, input.specialRegime);
  if (!simpleNationalOption || !specialRegime) {
    return invalid(ISSUER_PROFILE_PROBLEM.INVALID_REGIME);
  }

  const taxRegimeValue = input.simpleNationalTaxRegime || null;
  const simpleNationalTaxRegime = taxRegimeValue
    ? oneOf(SIMPLE_NATIONAL_TAX_REGIME_CODES, taxRegimeValue)
    : null;
  if (taxRegimeValue && !simpleNationalTaxRegime) {
    return invalid(ISSUER_PROFILE_PROBLEM.INVALID_REGIME);
  }

  const cpfWithSimples =
    document.type === FEDERAL_DOCUMENT_TYPE.CPF &&
    (simpleNationalOption !== SIMPLE_NATIONAL_OPTION.NOT_OPTANT ||
      Boolean(simpleNationalTaxRegime));
  if (cpfWithSimples) return invalid(ISSUER_PROFILE_PROBLEM.CPF_WITH_SIMPLES);

  if (
    simpleNationalOption === SIMPLE_NATIONAL_OPTION.ME_EPP &&
    !simpleNationalTaxRegime
  ) {
    return invalid(ISSUER_PROFILE_PROBLEM.MISSING_SIMPLES_TAX_REGIME);
  }

  return {
    profile: {
      document,
      municipalityCode: input.municipalityCode,
      municipalRegistration: input.municipalRegistration || null,
      simpleNationalOption,
      specialRegime,
      simpleNationalTaxRegime,
    },
    problem: null,
  };
}
