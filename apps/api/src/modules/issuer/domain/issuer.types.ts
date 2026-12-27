import { DomainError } from '../../../shared/errors/domain-error';
import type { FederalDocument } from '../../../shared/fiscal/federal-document';
import type {
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIME_CODES,
  SPECIAL_REGIME_CODES,
} from '../../dps/domain/dps.constants';

export interface IssuerProfile {
  document: FederalDocument;
  municipalityCode: string;
  municipalRegistration: string | null;
  simpleNationalOption: (typeof SIMPLE_NATIONAL_OPTIONS)[number];
  specialRegime: (typeof SPECIAL_REGIME_CODES)[number];
  simpleNationalTaxRegime:
    (typeof SIMPLE_NATIONAL_TAX_REGIME_CODES)[number] | null;
}
export const ISSUER_PROFILE_ERROR = {
  NOT_CONFIGURED: 'not_configured',
  MISMATCH: 'mismatch',
} as const;
export type IssuerProfileErrorCode =
  (typeof ISSUER_PROFILE_ERROR)[keyof typeof ISSUER_PROFILE_ERROR];
export class IssuerProfileError extends DomainError<IssuerProfileErrorCode> {
  constructor(code: IssuerProfileErrorCode) {
    super(code);
  }
}
