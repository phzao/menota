import { Inject, Injectable, Logger } from '@nestjs/common';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import { GOVERNMENT_CODE } from '@shared/fiscal/fiscal-codes';
import {
  isGovernmentUnavailable,
  unavailabilityReason,
} from '@shared/sefin/government-unavailable';
import { SefinTarget } from '@shared/sefin/mtls-client.port';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';

import {
  accessKeyFromLookup,
  authorizationEvidence,
} from '../domain/authorized-nfse';
import {
  AuthorizedNfse,
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceOperation,
  OperationView,
} from '../domain/issuance.types';
import { isDpsNotFound, toOperationView } from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';
import { NFSE_GATEWAY, NfseGateway } from '../domain/ports/nfse.gateway';

import { RejectionReviewCommand } from './issuance.commands';
import { readinessFailure } from './issuance-failures';
import { OperationAccessService } from './operation-access.service';

type DpsLookup =
  | { found: 'authorization'; authorized: AuthorizedNfse }
  | { found: 'nothing' }
  | { found: 'inconclusive' };

@Injectable()
export class ReviewRejectionService {
  private readonly logger = new Logger(ReviewRejectionService.name);

  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    @Inject(NFSE_GATEWAY) private readonly gateway: NfseGateway,
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    private readonly access: OperationAccessService,
  ) {}

  async confirm(command: RejectionReviewCommand): Promise<OperationView> {
    const operation = await this.manuallyRejected(command);
    const lookup = await this.lookUp(operation);
    if (lookup.found === 'authorization') {
      throw new IssuanceError(ISSUANCE_ERROR.AUTHORIZATION_FOUND);
    }
    if (lookup.found === 'inconclusive') {
      throw new IssuanceError(ISSUANCE_ERROR.REJECTION_UNCONFIRMED);
    }

    return toOperationView(
      await this.operations.confirmRejection({
        operationId: operation.id,
        apiKeyId: command.identity.id,
        evidence: withLookup(command.evidence, GOVERNMENT_CODE.DPS_NOT_FOUND),
      }),
    );
  }

  async correct(command: RejectionReviewCommand): Promise<OperationView> {
    const operation = await this.manuallyRejected(command);
    const lookup = await this.lookUp(operation);
    if (lookup.found !== 'authorization') {
      throw new IssuanceError(ISSUANCE_ERROR.AUTHORIZATION_UNCONFIRMED);
    }

    return toOperationView(
      await this.operations.overrideRejection(
        {
          operationId: operation.id,
          apiKeyId: command.identity.id,
          evidence: withLookup(
            command.evidence,
            `NFS-e ${lookup.authorized.accessKey}`,
          ),
        },
        lookup.authorized,
      ),
    );
  }

  private async manuallyRejected(
    command: RejectionReviewCommand,
  ): Promise<IssuanceOperation> {
    if (!hasPermission(command.identity, PERMISSION.RESOLVE_OPERATIONS)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    const operation = await this.access.findForCaller(
      command.operationId,
      command.identity,
    );
    const review =
      operation.state === ISSUANCE_STATE.REJECTED
        ? await this.operations.rejectionReview(operation.id)
        : null;
    if (!review) throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);

    return operation;
  }

  private async lookUp(operation: IssuanceOperation): Promise<DpsLookup> {
    const target: SefinTarget = {
      environment: operation.environment,
      credential: await this.credential(),
    };

    try {
      const answer = await this.gateway.findDps(target, operation.dpsId);
      if (isDpsNotFound(answer)) return { found: 'nothing' };

      const accessKey = accessKeyFromLookup(answer);
      if (!accessKey) return { found: 'inconclusive' };

      const { authorized } = authorizationEvidence(
        await this.gateway.retrieveNfse(target, accessKey),
        operation.dpsId,
      );
      return authorized?.accessKey === accessKey
        ? { found: 'authorization', authorized }
        : { found: 'inconclusive' };
    } catch (error) {
      if (!isGovernmentUnavailable(error)) throw error;

      this.logger.warn(
        `Rejection review lookup failed: ${unavailabilityReason(error)}`,
      );
      throw new IssuanceError(ISSUANCE_ERROR.NOT_READY);
    }
  }

  private async credential(): Promise<SefinTarget['credential']> {
    try {
      return await this.settings.credential();
    } catch (error) {
      throw readinessFailure(error);
    }
  }
}

function withLookup(evidence: string, answer: string): string {
  return `${evidence}\n[SEFIN ${answer}, ${new Date().toISOString()}]`;
}
