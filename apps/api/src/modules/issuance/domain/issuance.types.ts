import { z } from 'zod';

import type { NfseEnvironment } from '@config/app-config';

import { DomainError } from '@shared/errors/domain-error';
import type { ValidationDetail } from '@shared/errors/validation-details';
import type { DiscardReason } from '@shared/operations/discard';
import { DISCARDED_STATE } from '@shared/operations/discard';

import type { SubstitutionReasonCode } from '@modules/dps/domain/dps.constants';
import { dpsInputSchema } from '@modules/dps/domain/dps.types';

import type { OperationSummary } from './operation-summary';

export const VALIDATION_ONLY_DPS_NUMBER = '1';

export const issuanceInputSchema = z
  .strictObject({ ...dpsInputSchema.shape, contributorId: z.string().uuid() })
  .omit({ number: true, substitution: true })
  .extend({
    municipalityCode: dpsInputSchema.shape.municipalityCode.optional(),
    contributor: dpsInputSchema.shape.contributor.optional(),
  });

export type IssuanceInput = z.infer<typeof issuanceInputSchema>;

export const issuanceRequestSchema = issuanceInputSchema.extend({
  serviceTemplateId: z.uuid().optional(),
  serviceTemplateUpdatedAt: z.iso.datetime().optional(),
  service: dpsInputSchema.shape.service.partial().optional(),
  values: dpsInputSchema.shape.values.partial().optional(),
});

export type IssuanceRequest = z.infer<typeof issuanceRequestSchema>;

export const ISSUANCE_STATE = {
  ALLOCATED: 'allocated',
  SIGNED: 'signed',
  SUBMITTING: 'submitting',
  AUTHORIZED: 'authorized',
  REJECTED: 'rejected',
  UNCERTAIN: 'uncertain',
  NEEDS_ATTENTION: 'needs_attention',
  DISCARDED: DISCARDED_STATE,
} as const;

export type IssuanceState =
  (typeof ISSUANCE_STATE)[keyof typeof ISSUANCE_STATE];

export const ISSUANCE_STATES: readonly IssuanceState[] =
  Object.values(ISSUANCE_STATE);

export const OUTCOME = {
  AUTHORIZED: 'authorized',
  REJECTED: 'rejected',
  UNCERTAIN: 'uncertain',
} as const;

export type Outcome = (typeof OUTCOME)[keyof typeof OUTCOME];

export const CATEGORY = {
  BUSINESS: 'business',
  ACCESS: 'access',
  TRANSPORT: 'transport',
  UNKNOWN: 'unknown',
} as const;

export type Category = (typeof CATEGORY)[keyof typeof CATEGORY];

export const FOLLOW_UP = {
  NONE: 'none',
  RECONCILE: 'reconcile',
} as const;

export type FollowUp = (typeof FOLLOW_UP)[keyof typeof FOLLOW_UP];

export const MANUAL_OUTCOMES = [
  ISSUANCE_STATE.AUTHORIZED,
  ISSUANCE_STATE.REJECTED,
] as const;

export type ManualOutcome = (typeof MANUAL_OUTCOMES)[number];

export const CERTIFICATE_CHANGE_ACTION = {
  TRANSMIT: 'transmit',
  DISCARD: 'discard',
} as const;

export type CertificateChangeAction =
  (typeof CERTIFICATE_CHANGE_ACTION)[keyof typeof CERTIFICATE_CHANGE_ACTION];

export const CERTIFICATE_CHANGE_ACTIONS: readonly CertificateChangeAction[] =
  Object.values(CERTIFICATE_CHANGE_ACTION);

export const RESOLUTION_RECORD = {
  CERTIFICATE_ACCEPTED: 'certificate_accepted',
  DISCARDED: DISCARDED_STATE,
  REJECTION_CONFIRMED: 'rejection_confirmed',
  REJECTION_OVERRIDDEN: 'rejection_overridden',
} as const;

export const REJECTION_REVIEW = {
  UNCONFIRMED: 'unconfirmed',
  CONFIRMED: 'confirmed',
} as const;

export type RejectionReview =
  (typeof REJECTION_REVIEW)[keyof typeof REJECTION_REVIEW];

export interface ReplacementRequest {
  originalOperationId: string;
  accessKey: string;
  reasonCode: SubstitutionReasonCode;
  reason?: string;
}

export interface Classification {
  outcome: Outcome;
  category: Category;
  followUp: FollowUp;
  governmentCode: string | null;
}

export interface AuthorizedNfse {
  xml: string;
  accessKey: string;
}

export const AUTHORIZATION_PROBLEM = {
  HTTP_FAILURE: 'http_failure',
  UNREADABLE: 'unreadable',
  DPS_MISMATCH: 'dps_mismatch',
  ACCESS_KEY_MISMATCH: 'access_key_mismatch',
} as const;

export type AuthorizationProblem =
  (typeof AUTHORIZATION_PROBLEM)[keyof typeof AUTHORIZATION_PROBLEM];

export type AuthorizationEvidence =
  | { authorized: AuthorizedNfse; problem: null }
  | { authorized: null; problem: AuthorizationProblem };

export interface IssuanceOperation {
  id: string;
  contributorId: string;
  apiKeyId: string;
  requestSha256: string;
  originalRequestSha256: string | null;
  replacesOperationId: string | null;
  series: string;
  dpsNumber: string;
  dpsId: string;
  layout: string;
  environment: NfseEnvironment;
  state: IssuanceState;
  signedXml: string | null;
  signedXmlSha256: string | null;
  transmitCertificateDigest: string | null;
  discardReason: DiscardReason | null;
  nfseXml: string | null;
  nfseAccessKey: string | null;
  governmentCode: string | null;
  lastCategory: string | null;
  attemptNumber: number;
  reconciliationCount: number;
  summary: OperationSummary;
  nfseNumber: string | null;
  updatedAt: Date;
}

export interface ClaimedOperation {
  operation: IssuanceOperation;
  owner: string;
  leaseExpiresAt: string;
  signedXml: string;
}

export interface OperationView {
  id: string;
  state: IssuanceState;
  dpsId: string;
  layout: string;
  replacesOperationId: string | null;
  accessKey: string | null;
  category: string | null;
  governmentCode: string | null;
  reconciliationCount: number;
  discardReason: DiscardReason | null;
  environment: NfseEnvironment;
  nfseNumber: string | null;
  signingCertificateDigest: string | null;
  summary: OperationSummaryView;
  cancellation: CancellationView | null;
  updatedAt: string;
}

export interface OperationSummaryView {
  takerDocument: string | null;
  takerName: string | null;
  serviceAmount: string | null;
  issuedAt: string | null;
  serviceDescription: string | null;
}

export interface CancellationView {
  eventId: string;
  state: string;
}

export const LISTED_STATUS = {
  CANCELLED: 'cancelled',
} as const;

export type ListedStatus = IssuanceState | typeof LISTED_STATUS.CANCELLED;

export const PENDING_FILTER = 'pending';

export type OperationStatusFilter = ListedStatus | typeof PENDING_FILTER;

export const PENDING_OPERATION_STATES: readonly IssuanceState[] = [
  ISSUANCE_STATE.ALLOCATED,
  ISSUANCE_STATE.SIGNED,
  ISSUANCE_STATE.SUBMITTING,
  ISSUANCE_STATE.UNCERTAIN,
  ISSUANCE_STATE.NEEDS_ATTENTION,
];

// A signed or uncertain invoice may still become an authorized one.
export const SIMILAR_OPERATION_STATES: readonly IssuanceState[] = [
  ...PENDING_OPERATION_STATES,
  ISSUANCE_STATE.AUTHORIZED,
];

export interface OperationListItem extends OperationView {
  status: ListedStatus;
}

export interface OperationPage {
  items: OperationListItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface SimilarOperations {
  windowHours: number;
  items: OperationListItem[];
}

export interface AttemptView {
  attemptNumber: number;
  startedAt: string;
  finishedAt: string | null;
  httpStatus: number | null;
  governmentCode: string | null;
  outcome: string | null;
  category: string | null;
  followUp: string | null;
}

export const ISSUANCE_ERROR = {
  NOT_FOUND: 'not_found',
  NOT_AUTHORIZED: 'not_authorized',
  INVALID_INPUT: 'invalid_input',
  IDEMPOTENCY_CONFLICT: 'idempotency_conflict',
  OPERATION_CONFLICT: 'operation_conflict',
  INVALID_TRANSITION: 'invalid_transition',
  DOCUMENT_INVALID: 'document_invalid',
  NOT_READY: 'not_ready',
  CERTIFICATE_CHANGED: 'certificate_changed',
  XML_UNAVAILABLE: 'xml_unavailable',
  SERVICE_TEMPLATE_UNAVAILABLE: 'service_template_unavailable',
  SERVICE_TEMPLATE_CHANGED: 'service_template_changed',
  REJECTION_UNCONFIRMED: 'rejection_unconfirmed',
  AUTHORIZATION_UNCONFIRMED: 'authorization_unconfirmed',
  AUTHORIZATION_FOUND: 'authorization_found',
} as const;

export type IssuanceErrorCode =
  (typeof ISSUANCE_ERROR)[keyof typeof ISSUANCE_ERROR];

export class IssuanceError extends DomainError<IssuanceErrorCode> {
  constructor(
    code: IssuanceErrorCode,
    details?: readonly ValidationDetail[],
    readonly operationId: string | null = null,
  ) {
    super(code, details);
  }
}
