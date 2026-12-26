import type { KeyIdentity } from '@modules/access/domain/access.types';

import type { IssuanceOperation } from '../issuance.types';

export const OPERATION_ACCESS = 'OPERATION_ACCESS';

// What other modules may read about an operation.
export interface OperationAccess {
  // Refuses operations outside the contributors of the caller.
  findForCaller(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<IssuanceOperation>;
  current(operationId: string): Promise<IssuanceOperation>;
}
