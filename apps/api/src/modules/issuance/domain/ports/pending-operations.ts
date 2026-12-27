import type { KeyIdentity } from '@modules/access/domain/access.types';

import type { OperationView } from '../issuance.types';

export const PENDING_OPERATIONS = 'PENDING_OPERATIONS';

export interface OperationConsultation {
  view: OperationView;
  // Safe code when SEFIN could not be consulted.
  unavailable: string | null;
}

export interface PendingOperations {
  due(identity: KeyIdentity, limit: number): Promise<string[]>;
  consult(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<OperationConsultation>;
}
