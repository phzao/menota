import { Inject, Injectable } from '@nestjs/common';

import { KeyIdentity } from '@modules/access/domain/access.types';

import { ISSUANCE_STATE, RejectionReview } from '../domain/issuance.types';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';
import {
  SubstitutionFacts,
  SubstitutionStatus,
  substitutionStatus,
} from '../domain/substitution-rules';

import { OperationAccessService } from './operation-access.service';

export interface SubstitutionGroupView {
  originalOperationId: string;
  originalCancellation: string | null;
  status: SubstitutionStatus;
  substitutions: SubstitutionFacts[];
}

export interface OperationSituationView {
  manualRejection: RejectionReview | null;
  substitutionGroups: SubstitutionGroupView[];
}

@Injectable()
export class OperationSituationService {
  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    private readonly access: OperationAccessService,
  ) {}

  async get(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<OperationSituationView> {
    const operation = await this.access.findForCaller(operationId, identity);
    const originals = [operation.replacesOperationId, operation.id].filter(
      (id): id is string => id !== null,
    );
    const groups = await Promise.all(originals.map((id) => this.group(id)));

    return {
      manualRejection:
        operation.state === ISSUANCE_STATE.REJECTED
          ? await this.operations.rejectionReview(operation.id)
          : null,
      substitutionGroups: groups.filter(
        (group) => group.substitutions.length > 0,
      ),
    };
  }

  private async group(
    originalOperationId: string,
  ): Promise<SubstitutionGroupView> {
    const records = await this.operations.substitutions(originalOperationId);
    const cancellations = new Map(
      (
        await this.operations.cancellations([
          originalOperationId,
          ...records.map((record) => record.id),
        ])
      ).map((record) => [record.operationId, record.state]),
    );
    const substitutions = records.map(
      ({ id, state, unconfirmedRejection }) => ({
        id,
        state,
        unconfirmedRejection,
        cancellation: cancellations.get(id) ?? null,
      }),
    );
    const originalCancellation = cancellations.get(originalOperationId) ?? null;

    return {
      originalOperationId,
      originalCancellation,
      status: substitutionStatus(substitutions, originalCancellation),
      substitutions,
    };
  }
}
