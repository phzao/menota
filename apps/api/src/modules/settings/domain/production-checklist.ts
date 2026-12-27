import type { RevocationAssessment } from '@shared/certificate/revocation';
import { allowsProduction } from '@shared/certificate/revocation';
import type { FederalDocument } from '@shared/fiscal/federal-document';
import type { ClockAssessment } from '@shared/sefin/clock';
import { CLOCK_STATUS } from '@shared/sefin/clock';

export const PRODUCTION_CONDITION = {
  CERTIFICATE_VALID: 'certificate_valid',
  CERTIFICATE_NOT_REVOKED: 'certificate_not_revoked',
  SEFIN_CONFIRMED: 'production_sefin_confirmed',
  FISCAL_PROFILE_COMPLETE: 'fiscal_profile_complete',
  CLOCK_WITHIN_POLICY: 'clock_within_policy',
  NUMBERING_DECIDED: 'numbering_decided',
} as const;

export type ProductionCondition =
  (typeof PRODUCTION_CONDITION)[keyof typeof PRODUCTION_CONDITION];

export interface ProductionFacts {
  certificateDigest: string | null;
  revocation: RevocationAssessment | null;
  productionSefinDigest: string | null;
  fiscalProfileComplete: boolean;
  clock: ClockAssessment;
  numberingDecided: boolean;
}

export interface ProductionChecklist {
  ready: boolean;
  conditions: Record<ProductionCondition, boolean>;
  missing: ProductionCondition[];
}

export function productionChecklist(
  facts: ProductionFacts,
): ProductionChecklist {
  const certificateValid = facts.certificateDigest !== null;
  const conditions: Record<ProductionCondition, boolean> = {
    [PRODUCTION_CONDITION.CERTIFICATE_VALID]: certificateValid,
    [PRODUCTION_CONDITION.CERTIFICATE_NOT_REVOKED]:
      facts.revocation !== null && allowsProduction(facts.revocation),
    [PRODUCTION_CONDITION.SEFIN_CONFIRMED]:
      certificateValid &&
      facts.productionSefinDigest === facts.certificateDigest,
    [PRODUCTION_CONDITION.FISCAL_PROFILE_COMPLETE]: facts.fiscalProfileComplete,
    [PRODUCTION_CONDITION.CLOCK_WITHIN_POLICY]:
      facts.clock.status !== CLOCK_STATUS.BLOCKED,
    [PRODUCTION_CONDITION.NUMBERING_DECIDED]: facts.numberingDecided,
  };
  const missing = (Object.keys(conditions) as ProductionCondition[]).filter(
    (condition) => !conditions[condition],
  );

  return { ready: missing.length === 0, conditions, missing };
}

const DOCUMENT_SEPARATORS = /[^0-9A-Z]/g;

export function confirmsDocument(
  issuerDocument: FederalDocument,
  typed: string,
): boolean {
  return (
    typed.toUpperCase().replace(DOCUMENT_SEPARATORS, '') ===
    issuerDocument.value
  );
}
