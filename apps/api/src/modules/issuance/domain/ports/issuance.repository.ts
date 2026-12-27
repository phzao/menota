import type { NfseEnvironment } from '@config/app-config';

import type { DiscardReason } from '@shared/operations/discard';
import type {
  ReconciliationClaim,
  ReconciliationPolicy,
} from '@shared/operations/operation-policy';

import type {
  AuthorizedNfse,
  ClaimedOperation,
  Classification,
  IssuanceOperation,
  IssuanceState,
  ManualOutcome,
  RejectionReview,
} from '../issuance.types';
import type { OperationSummary } from '../operation-summary';
import type { SubstitutionRecord } from '../substitution-rules';

export const ISSUANCE_REPOSITORY = 'ISSUANCE_REPOSITORY';

export interface AllocationRequest {
  contributorId: string;
  apiKeyId: string;
  idempotencyKey: string;
  requestSha256: string;
  originalRequestSha256: string | null;
  replacesOperationId: string | null;
  series: string;
  // Local mode keeps the series in the database, where it may still change.
  seriesFromSettings: boolean;
  environment: NfseEnvironment;
  layout: string;
  dpsIdFor: (dpsNumber: string) => string;
  summary: OperationSummary;
}

export interface OperationListQuery {
  contributorIds: readonly string[];
  from: Date | null;
  to: Date | null;
  takerDocument: string | null;
  state: IssuanceState | null;
  cancelledOnly: boolean;
  pendingOnly: boolean;
  offset: number;
  limit: number;
}

export interface SimilarOperationsQuery {
  contributorId: string;
  environment: NfseEnvironment;
  takerDocument: string;
  serviceAmount: string;
  windowHours: number;
  limit: number;
  excluded: { apiKeyId: string; idempotencyKey: string } | null;
}

export interface OperationListResult {
  operations: IssuanceOperation[];
  total: number;
}

export interface AttemptRecord {
  attemptNumber: number;
  startedAt: Date;
  finishedAt: Date | null;
  httpStatus: number | null;
  governmentCode: string | null;
  outcome: string | null;
  category: string | null;
  followUp: string | null;
}

export interface CancellationRecord {
  operationId: string;
  eventId: string;
  state: string;
}

export interface SubmissionClaim {
  operationId: string;
  apiKeyId: string;
  leaseMs: number;
  configurationRevision: string | null;
}

export interface LeaseRenewal {
  operationId: string;
  owner: string;
  attemptNumber: number;
  leaseExpiresAt: string;
  leaseMs: number;
}

export interface SubmissionCompletion {
  operationId: string;
  owner: string;
  attemptNumber: number;
  classification: Classification;
  httpStatus: number | null;
  authorized: AuthorizedNfse | null;
}

export interface ManualResolution {
  operationId: string;
  apiKeyId: string;
  outcome: ManualOutcome;
  evidence: string;
  accessKey: string | null;
}

export interface SignedDocument {
  operationId: string;
  signedXml: string;
  sha256: string;
  certificateDigest: string;
}

export interface CertificateChangeResolution {
  operationId: string;
  apiKeyId: string;
  evidence: string;
  certificateDigest: string;
}

export interface UnsentDiscard {
  operationId: string;
  apiKeyId: string;
  evidence: string;
  state: IssuanceState;
  reason: DiscardReason;
}

export interface RejectionRecord {
  operationId: string;
  apiKeyId: string;
  evidence: string;
}

export interface IssuanceRepository {
  findOperation(id: string): Promise<IssuanceOperation | null>;
  findByIdempotency(
    apiKeyId: string,
    idempotencyKey: string,
  ): Promise<IssuanceOperation | null>;
  allocate(request: AllocationRequest): Promise<IssuanceOperation>;
  saveSigned(input: SignedDocument): Promise<IssuanceOperation | null>;
  claim(claim: SubmissionClaim): Promise<ClaimedOperation | null>;
  renewLease(renewal: LeaseRenewal): Promise<boolean>;
  finish(completion: SubmissionCompletion): Promise<IssuanceOperation | null>;
  recoverExpired(operationId: string): Promise<void>;
  claimReconciliation(
    operationId: string,
    policy: ReconciliationPolicy,
  ): Promise<ReconciliationClaim>;
  recordAnsweredLookup(operationId: string): Promise<void>;
  reconcileAuthorized(
    operationId: string,
    authorized: AuthorizedNfse,
  ): Promise<IssuanceOperation | null>;
  reconcileRejected(
    operationId: string,
    governmentCode: string,
  ): Promise<IssuanceOperation | null>;
  resolveManually(resolution: ManualResolution): Promise<IssuanceOperation>;
  acceptCertificate(
    resolution: CertificateChangeResolution,
  ): Promise<IssuanceOperation>;
  discardUnsent(discard: UnsentDiscard): Promise<IssuanceOperation>;
  rejectionReview(operationId: string): Promise<RejectionReview | null>;
  confirmRejection(review: RejectionRecord): Promise<IssuanceOperation>;
  overrideRejection(
    review: RejectionRecord,
    authorized: AuthorizedNfse,
  ): Promise<IssuanceOperation>;
  substitutions(originalOperationId: string): Promise<SubstitutionRecord[]>;
  list(query: OperationListQuery): Promise<OperationListResult>;
  findSimilar(query: SimilarOperationsQuery): Promise<IssuanceOperation[]>;
  attempts(operationId: string): Promise<AttemptRecord[]>;
  cancellations(operationIds: readonly string[]): Promise<CancellationRecord[]>;
  dueForReconciliation(
    contributorIds: readonly string[],
    limit: number,
  ): Promise<string[]>;
  missingSummary(
    afterId: string | null,
    limit: number,
  ): Promise<IssuanceOperation[]>;
  saveSummary(operationId: string, summary: OperationSummary): Promise<void>;
}
