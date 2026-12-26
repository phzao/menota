import { sha256Hex } from '@shared/crypto/sha256';
import { validationDetails } from '@shared/errors/validation-details';
import {
  ACCEPTED_EVENT_STATE,
  GOVERNMENT_CODE,
  isRuleRejectionCode,
  NFSE_ACCESS_KEY_PATTERN,
} from '@shared/fiscal/fiscal-codes';
import { HTTP_STATUS } from '@shared/http/http-status';
import { originalRequestHash } from '@shared/operations/request-hash';
import type { GovernmentResponse } from '@shared/sefin/government-response';
import { governmentCode } from '@shared/sefin/government-response';

import { dpsInputSchema } from '@modules/dps/domain/dps.types';
import type { NormalizedIssuance } from '@modules/issuer/domain/issuer-rules';

import type {
  AuthorizedNfse,
  CancellationView,
  Classification,
  IssuanceInput,
  IssuanceOperation,
  IssuanceRequest,
  IssuanceState,
  ListedStatus,
  OperationView,
  ReplacementRequest,
} from './issuance.types';
import {
  CATEGORY,
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  LISTED_STATUS,
  OUTCOME,
  VALIDATION_ONLY_DPS_NUMBER,
} from './issuance.types';

const PRE_SUBMISSION_STATES: ReadonlySet<IssuanceState> = new Set([
  ISSUANCE_STATE.ALLOCATED,
  ISSUANCE_STATE.SIGNED,
]);

export function issuableForDps(
  normalized: NormalizedIssuance,
): NormalizedIssuance {
  const { contributorId: _contributorId, ...dps } = normalized;
  const parsed = dpsInputSchema.safeParse({
    ...dps,
    number: VALIDATION_ONLY_DPS_NUMBER,
  });
  if (!parsed.success) {
    throw new IssuanceError(
      ISSUANCE_ERROR.INVALID_INPUT,
      validationDetails(parsed.error),
    );
  }

  return { ...normalized, contributor: parsed.data.contributor };
}

export function hashNormalizedIssuance(
  input: NormalizedIssuance,
  replacement?: ReplacementRequest,
): string {
  const payload = {
    contributorId: input.contributorId,
    environment: input.environment,
    municipalityCode: input.municipalityCode,
    contributor: input.contributor,
    series: input.series,
    issuedAt: input.issuedAt,
    competenceDate: input.competenceDate,
    applicationVersion: input.applicationVersion,
    taker: input.taker,
    service: input.service,
    values: input.values,
    replacement,
  };
  return sha256Hex(JSON.stringify(payload));
}

export function hashIssuanceRequest(
  input: IssuanceInput,
  replacement?: ReplacementRequest,
): string {
  const payload = replacement ? { input, replacement } : input;
  return sha256Hex(JSON.stringify(payload));
}

// The server fills in the application version, so it may change on a retry.
export function hashOriginalIssuance(
  request: IssuanceRequest,
  substitution?: {
    originalOperationId: string;
    reasonCode: string;
    reason?: string;
  },
): string {
  const { applicationVersion: _applicationVersion, ...sent } = request;
  return originalRequestHash({ request: sent, substitution });
}

const RECONCILABLE_STATES: ReadonlySet<IssuanceState> = new Set([
  ISSUANCE_STATE.UNCERTAIN,
  ISSUANCE_STATE.NEEDS_ATTENTION,
]);

export function isReconcilable(state: IssuanceState): boolean {
  return RECONCILABLE_STATES.has(state);
}

export function isPreSubmission(state: IssuanceState): boolean {
  return PRE_SUBMISSION_STATES.has(state);
}

export function stateAfterSubmission(
  classification: Classification,
  authorized: AuthorizedNfse | null,
): IssuanceState {
  if (authorized) return ISSUANCE_STATE.AUTHORIZED;

  const definitiveBusinessRejection =
    classification.outcome === OUTCOME.REJECTED &&
    classification.category === CATEGORY.BUSINESS;

  return definitiveBusinessRejection
    ? ISSUANCE_STATE.REJECTED
    : ISSUANCE_STATE.UNCERTAIN;
}

export function canBeSubstituted(
  original: IssuanceOperation,
  input: IssuanceInput,
): boolean {
  return (
    original.state === ISSUANCE_STATE.AUTHORIZED &&
    original.nfseAccessKey !== null &&
    NFSE_ACCESS_KEY_PATTERN.test(original.nfseAccessKey) &&
    original.contributorId === input.contributorId &&
    original.environment === input.environment
  );
}

export function isSignedDocumentIntact(operation: IssuanceOperation): boolean {
  const { signedXml, signedXmlSha256 } = operation;

  return (
    signedXml !== null &&
    signedXmlSha256 !== null &&
    sha256Hex(signedXml) === signedXmlSha256
  );
}

export function wasRejectedByRule(operation: IssuanceOperation): boolean {
  return isRuleRejectionCode(operation.governmentCode);
}

export function isDpsNotFound(lookup: GovernmentResponse): boolean {
  return (
    lookup.status === HTTP_STATUS.NOT_FOUND &&
    governmentCode(lookup.body) === GOVERNMENT_CODE.DPS_NOT_FOUND
  );
}

export function isConfirmedRuleRejection(
  operation: IssuanceOperation,
  lookup: GovernmentResponse,
): boolean {
  return (
    operation.state === ISSUANCE_STATE.UNCERTAIN &&
    wasRejectedByRule(operation) &&
    isDpsNotFound(lookup)
  );
}

export function dpsSourceFor(input: {
  issuance: IssuanceInput;
  dpsNumber: string;
  replacement?: ReplacementRequest;
}): Record<string, unknown> {
  const { contributorId, ...dpsFields } = input.issuance;
  const { replacement } = input;

  return {
    ...dpsFields,
    number: input.dpsNumber,
    substitution: replacement
      ? {
          accessKey: replacement.accessKey,
          reasonCode: replacement.reasonCode,
          reason: replacement.reason,
        }
      : undefined,
  };
}

export function toOperationView(
  operation: IssuanceOperation,
  cancellation: CancellationView | null = null,
): OperationView {
  const { summary } = operation;
  return {
    id: operation.id,
    state: operation.state,
    dpsId: operation.dpsId,
    layout: operation.layout,
    replacesOperationId: operation.replacesOperationId,
    accessKey: operation.nfseAccessKey,
    category: operation.lastCategory,
    governmentCode: operation.governmentCode,
    reconciliationCount: operation.reconciliationCount,
    discardReason: operation.discardReason,
    environment: operation.environment,
    nfseNumber: operation.nfseNumber,
    signingCertificateDigest: operation.transmitCertificateDigest,
    summary: {
      takerDocument: summary.takerDocument,
      takerName: summary.takerName,
      serviceAmount: summary.serviceAmount,
      issuedAt: summary.issuedAt?.toISOString() ?? null,
      serviceDescription: summary.serviceDescription,
    },
    cancellation,
    updatedAt: operation.updatedAt.toISOString(),
  };
}

export function listedStatus(view: OperationView): ListedStatus {
  return view.cancellation?.state === ACCEPTED_EVENT_STATE
    ? LISTED_STATUS.CANCELLED
    : view.state;
}
