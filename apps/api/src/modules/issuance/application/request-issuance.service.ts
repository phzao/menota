import { Inject, Injectable } from '@nestjs/common';

import {
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceErrorCode,
  IssuanceOperation,
  OperationView,
} from '../domain/issuance.types';
import {
  hashOriginalIssuance,
  toOperationView,
} from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';

import {
  RequestIssuanceCommand,
  RequestSubstitutionCommand,
} from './issuance.commands';
import { idempotencyConflict } from './issuance-failures';
import { IssuanceRequestResolver } from './issuance-request.resolver';
import { IssueOperationService } from './issue-operation.service';
import { OperationAccessService } from './operation-access.service';

const TEMPLATE_ERRORS: ReadonlySet<IssuanceErrorCode> = new Set([
  ISSUANCE_ERROR.SERVICE_TEMPLATE_CHANGED,
  ISSUANCE_ERROR.SERVICE_TEMPLATE_UNAVAILABLE,
]);

@Injectable()
export class RequestIssuanceService {
  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    private readonly access: OperationAccessService,
    private readonly requests: IssuanceRequestResolver,
    private readonly issuer: IssueOperationService,
  ) {}

  issue(command: RequestIssuanceCommand): Promise<OperationView> {
    const { request, idempotencyKey, identity } = command;
    const originalRequestSha256 = hashOriginalIssuance(request);

    return this.replayOrStart(command, originalRequestSha256, async () =>
      this.issuer.issue({
        input: await this.requests.resolve(request, identity),
        idempotencyKey,
        identity,
        originalRequestSha256,
      }),
    );
  }

  substitute(command: RequestSubstitutionCommand): Promise<OperationView> {
    const { request, idempotencyKey, identity } = command;
    const { originalOperationId, reasonCode, reason } = command;
    const originalRequestSha256 = hashOriginalIssuance(request, {
      originalOperationId,
      reasonCode,
      reason,
    });

    return this.replayOrStart(command, originalRequestSha256, async () =>
      this.issuer.substitute({
        originalOperationId,
        input: await this.requests.resolve(request, identity),
        reasonCode,
        reason,
        idempotencyKey,
        identity,
        originalRequestSha256,
      }),
    );
  }

  private async replayOrStart(
    command: RequestIssuanceCommand,
    originalRequestSha256: string,
    start: () => Promise<OperationView>,
  ): Promise<OperationView> {
    const { request, idempotencyKey, identity } = command;
    if (!identity.contributorIds.includes(request.contributorId)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    const existing = await this.operations.findByIdempotency(
      identity.id,
      idempotencyKey,
    );
    // Operations from before this hash keep the normalized comparison.
    if (!existing || existing.originalRequestSha256 === null) return start();
    if (existing.originalRequestSha256 !== originalRequestSha256) {
      throw idempotencyConflict(existing, identity);
    }

    if (existing.state === ISSUANCE_STATE.SIGNED) {
      return this.issuer.resumeSigned(existing, identity);
    }
    if (existing.state === ISSUANCE_STATE.ALLOCATED) {
      return this.resumeAllocated(existing, command, start);
    }
    return toOperationView(
      await this.access.refreshForCaller(existing.id, identity),
    );
  }

  private async resumeAllocated(
    existing: IssuanceOperation,
    command: RequestIssuanceCommand,
    start: () => Promise<OperationView>,
  ): Promise<OperationView> {
    try {
      return await start();
    } catch (error) {
      if (error instanceof IssuanceError && TEMPLATE_ERRORS.has(error.code)) {
        throw idempotencyConflict(existing, command.identity);
      }
      throw error;
    }
  }
}
