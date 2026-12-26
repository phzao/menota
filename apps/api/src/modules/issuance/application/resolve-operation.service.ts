import { Inject, Injectable } from '@nestjs/common';

import { hasPermission, PERMISSION } from '@shared/access/permissions';

import {
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  OperationView,
} from '../domain/issuance.types';
import { toOperationView } from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';

import { ResolveCommand } from './issuance.commands';
import { OperationAccessService } from './operation-access.service';

@Injectable()
export class ResolveOperationService {
  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    private readonly access: OperationAccessService,
  ) {}

  async resolve(command: ResolveCommand): Promise<OperationView> {
    if (!hasPermission(command.identity, PERMISSION.RESOLVE_OPERATIONS)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    await this.access.findForCaller(command.operationId, command.identity);

    const missingAccessKey =
      command.outcome === ISSUANCE_STATE.AUTHORIZED && !command.accessKey;
    if (missingAccessKey) throw new IssuanceError(ISSUANCE_ERROR.INVALID_INPUT);

    const resolved = await this.operations.resolveManually({
      operationId: command.operationId,
      apiKeyId: command.identity.id,
      outcome: command.outcome,
      evidence: command.evidence,
      accessKey: command.accessKey,
    });

    return toOperationView(resolved);
  }
}
