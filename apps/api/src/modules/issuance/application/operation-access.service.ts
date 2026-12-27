import { Inject, Injectable } from '@nestjs/common';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceOperation,
} from '../domain/issuance.types';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';
import { OperationAccess } from '../domain/ports/operation-access';

@Injectable()
export class OperationAccessService implements OperationAccess {
  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
  ) {}

  async findForCaller(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<IssuanceOperation> {
    const operation = await this.operations.findOperation(operationId);

    if (
      !operation ||
      !identity.contributorIds.includes(operation.contributorId)
    ) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_FOUND);
    }

    return operation;
  }

  async refreshForCaller(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<IssuanceOperation> {
    const operation = await this.findForCaller(operationId, identity);

    if (operation.state === ISSUANCE_STATE.SUBMITTING) {
      await this.operations.recoverExpired(operationId);
    }

    return this.current(operationId);
  }

  async current(operationId: string): Promise<IssuanceOperation> {
    const operation = await this.operations.findOperation(operationId);
    if (!operation) throw new IssuanceError(ISSUANCE_ERROR.NOT_FOUND);

    return operation;
  }
}
