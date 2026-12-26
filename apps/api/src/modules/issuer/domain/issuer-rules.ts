import type { FederalDocument } from '@shared/fiscal/federal-document';
import { FEDERAL_DOCUMENT_TYPE } from '@shared/fiscal/federal-document';

import type { DpsInput } from '@modules/dps/domain/dps.types';
import type { IssuanceInput } from '@modules/issuance/domain/issuance.types';

import type { IssuerProfile } from './issuer.types';
import { ISSUER_PROFILE_ERROR, IssuerProfileError } from './issuer.types';

export type NormalizedIssuance = Omit<
  IssuanceInput,
  'municipalityCode' | 'contributor'
> &
  Pick<DpsInput, 'municipalityCode' | 'contributor'>;

type LegacyContributor = NonNullable<IssuanceInput['contributor']>;
type ProviderContributor = DpsInput['contributor'];

export function profileContributor(
  profile: IssuerProfile,
): ProviderContributor {
  const document =
    profile.document.type === FEDERAL_DOCUMENT_TYPE.CPF
      ? { cpf: profile.document.value }
      : { cnpj: profile.document.value };

  return {
    ...document,
    municipalRegistration: profile.municipalRegistration ?? undefined,
    simpleNationalOption: profile.simpleNationalOption,
    specialRegime: profile.specialRegime,
    simpleNationalTaxRegime: profile.simpleNationalTaxRegime ?? undefined,
  };
}

function matchesWhenGiven<T>(
  given: T | undefined,
  expected: T | undefined,
): boolean {
  return given === undefined || given === expected;
}

function legacyContributorMatches(
  legacy: LegacyContributor,
  expected: ProviderContributor,
): boolean {
  return (
    matchesWhenGiven(legacy.cnpj, expected.cnpj) &&
    matchesWhenGiven(legacy.cpf, expected.cpf) &&
    matchesWhenGiven(
      legacy.municipalRegistration,
      expected.municipalRegistration,
    ) &&
    legacy.simpleNationalOption === expected.simpleNationalOption &&
    legacy.specialRegime === expected.specialRegime &&
    matchesWhenGiven(
      legacy.simpleNationalTaxRegime,
      expected.simpleNationalTaxRegime,
    )
  );
}

export function normalizeIssuance(
  input: IssuanceInput,
  profile: IssuerProfile,
): NormalizedIssuance {
  const contributor = profileContributor(profile);
  const municipalityMatches = matchesWhenGiven(
    input.municipalityCode,
    profile.municipalityCode,
  );
  const contributorMatches =
    !input.contributor ||
    legacyContributorMatches(input.contributor, contributor);

  if (!municipalityMatches || !contributorMatches) {
    throw new IssuerProfileError(ISSUER_PROFILE_ERROR.MISMATCH);
  }

  const {
    contributor: _legacyContributor,
    municipalityCode: _legacyMunicipality,
    ...operation
  } = input;

  return {
    ...operation,
    municipalityCode: profile.municipalityCode,
    contributor,
  };
}

export function isSameIssuer(
  document: FederalDocument,
  profile: IssuerProfile,
): boolean {
  return (
    document.type === profile.document.type &&
    document.value === profile.document.value
  );
}

export function assertSameIssuer(
  document: FederalDocument,
  profile: IssuerProfile,
): void {
  if (!isSameIssuer(document, profile)) {
    throw new IssuerProfileError(ISSUER_PROFILE_ERROR.MISMATCH);
  }
}
