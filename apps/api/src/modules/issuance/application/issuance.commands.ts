import type { KeyIdentity } from '@modules/access/domain/access.types';
import type { SubstitutionReasonCode } from '@modules/dps/domain/dps.constants';

import type {
  CertificateChangeAction,
  IssuanceInput,
  IssuanceRequest,
  ManualOutcome,
} from '../domain/issuance.types';

export interface IssueCommand {
  input: IssuanceInput;
  idempotencyKey: string;
  identity: KeyIdentity;
  originalRequestSha256?: string;
}

export interface RequestIssuanceCommand {
  request: IssuanceRequest;
  idempotencyKey: string;
  identity: KeyIdentity;
}

export interface RequestSubstitutionCommand extends RequestIssuanceCommand {
  originalOperationId: string;
  reasonCode: SubstitutionReasonCode;
  reason?: string;
}

export interface SubstituteCommand extends IssueCommand {
  originalOperationId: string;
  reasonCode: SubstitutionReasonCode;
  reason?: string;
}

export interface ResolveCommand {
  operationId: string;
  identity: KeyIdentity;
  outcome: ManualOutcome;
  evidence: string;
  accessKey: string | null;
}

export interface RejectionReviewCommand {
  operationId: string;
  identity: KeyIdentity;
  evidence: string;
}

export interface CertificateChangeCommand {
  operationId: string;
  identity: KeyIdentity;
  action: CertificateChangeAction;
  evidence: string;
}
