import {
  GOVERNMENT_CODE,
  isRuleRejectionCode,
} from '@shared/fiscal/fiscal-codes';
import {
  isAccessDeniedStatus,
  isServerErrorStatus,
  NO_HTTP_STATUS,
} from '@shared/http/http-status';
import type { GovernmentResponse } from '@shared/sefin/government-response';
import { governmentCode } from '@shared/sefin/government-response';

import { authorizationEvidence } from './authorized-nfse';
import type {
  AuthorizationProblem,
  AuthorizedNfse,
  Category,
  Classification,
  Outcome,
} from './issuance.types';
import { CATEGORY, FOLLOW_UP, OUTCOME } from './issuance.types';

const DUPLICATE_DPS_CODES: ReadonlySet<string> = new Set<string>();

export type SubmissionResponse = GovernmentResponse;

export interface SubmissionResult {
  classification: Classification;
  authorized: AuthorizedNfse | null;
  problem: AuthorizationProblem | null;
}

function classification(
  outcome: Outcome,
  category: Category,
  code: string | null,
): Classification {
  const needsReconciliation =
    outcome === OUTCOME.UNCERTAIN || category === CATEGORY.ACCESS;

  return {
    outcome,
    category,
    followUp: needsReconciliation ? FOLLOW_UP.RECONCILE : FOLLOW_UP.NONE,
    governmentCode: code,
  };
}

export function classifyGovernmentResponse(
  status: number,
  body: unknown,
): Classification {
  if (isAccessDeniedStatus(status)) {
    return classification(OUTCOME.REJECTED, CATEGORY.ACCESS, null);
  }

  const code = governmentCode(body);
  const transportFailure =
    isServerErrorStatus(status) ||
    status === NO_HTTP_STATUS ||
    code === GOVERNMENT_CODE.UNCATALOGUED_ERROR;

  if (transportFailure) {
    return classification(OUTCOME.UNCERTAIN, CATEGORY.TRANSPORT, code);
  }

  if (code && DUPLICATE_DPS_CODES.has(code)) {
    return classification(OUTCOME.UNCERTAIN, CATEGORY.BUSINESS, code);
  }

  if (isRuleRejectionCode(code)) {
    return classification(OUTCOME.REJECTED, CATEGORY.BUSINESS, code);
  }

  return classification(OUTCOME.UNCERTAIN, CATEGORY.UNKNOWN, code);
}

export function classifySubmission(
  response: SubmissionResponse,
  dpsId: string,
): SubmissionResult {
  const { authorized, problem } = authorizationEvidence(response, dpsId);

  if (authorized) {
    return {
      classification: classification(
        OUTCOME.AUTHORIZED,
        CATEGORY.BUSINESS,
        null,
      ),
      authorized,
      problem,
    };
  }

  if (response.malformed && !isAccessDeniedStatus(response.status)) {
    return {
      classification: classification(
        OUTCOME.UNCERTAIN,
        CATEGORY.TRANSPORT,
        null,
      ),
      authorized: null,
      problem,
    };
  }

  return {
    classification: classifyGovernmentResponse(response.status, response.body),
    authorized: null,
    problem,
  };
}
