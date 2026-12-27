import type { DiscardReason } from '@shared/operations/discard';
import type {
  ReconciliationClaim,
  ReconciliationPolicy,
} from '@shared/operations/operation-policy';

import type { EventState, FiscalEvent } from '../events.types';

export const EVENT_REPOSITORY = 'EVENT_REPOSITORY';

export interface EventAllocation {
  operationId: string;
  contributorId: string;
  apiKeyId: string;
  accessKey: string;
  idempotencyKey: string;
  requestHash: string;
}

export interface SignedEvent {
  eventId: string;
  signedXml: string;
  sha256: string;
  certificateDigest: string;
}

export interface EventDiscard {
  eventId: string;
  operationId: string;
  apiKeyId: string;
  evidence: string;
  state: EventState;
  reason: DiscardReason;
}

export interface EventCertificateAcceptance {
  eventId: string;
  certificateDigest: string;
}

export interface EventSubmissionClaim {
  eventId: string;
  leaseMs: number;
  configurationRevision: string | null;
}

export interface EventLeaseRenewal {
  eventId: string;
  owner: string;
  attemptNumber: number;
  leaseExpiresAt: string;
  leaseMs: number;
}

export interface EventClaim {
  event: FiscalEvent;
  owner: string;
  leaseExpiresAt: string;
  signedXml: string;
}

export interface EventCompletion {
  eventId: string;
  owner: string;
  attemptNumber: number;
  eventXml: string | null;
}

export interface ConfirmedEvent extends EventAllocation {
  eventXml: string;
}

export interface EventRepository {
  findCancellation(operationId: string): Promise<FiscalEvent | null>;
  recordCancellation(input: ConfirmedEvent): Promise<FiscalEvent>;
  find(id: string): Promise<FiscalEvent | null>;
  findByIdempotency(apiKeyId: string, key: string): Promise<FiscalEvent | null>;
  allocate(input: EventAllocation): Promise<FiscalEvent>;
  saveSigned(input: SignedEvent): Promise<FiscalEvent | null>;
  claim(input: EventSubmissionClaim): Promise<EventClaim | null>;
  renewLease(renewal: EventLeaseRenewal): Promise<boolean>;
  finish(input: EventCompletion): Promise<FiscalEvent | null>;
  recoverExpired(id: string): Promise<void>;
  claimReconciliation(
    id: string,
    policy: ReconciliationPolicy,
  ): Promise<ReconciliationClaim>;
  recordAnsweredLookup(id: string): Promise<void>;
  acceptReconciled(id: string, eventXml: string): Promise<void>;
  discardUnsent(input: EventDiscard): Promise<FiscalEvent>;
  acceptCertificate(input: EventCertificateAcceptance): Promise<FiscalEvent>;
  dueForReconciliation(
    contributorIds: readonly string[],
    limit: number,
  ): Promise<string[]>;
}
