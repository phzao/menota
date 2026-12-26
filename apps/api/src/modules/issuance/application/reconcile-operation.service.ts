import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  RECONCILIATION_CLAIM,
  RECONCILIATION_POLICY,
} from '@shared/operations/operation-policy';
import {
  isGovernmentUnavailable,
  unavailabilityReason,
} from '@shared/sefin/government-unavailable';
import { SefinTarget } from '@shared/sefin/mtls-client.port';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  accessKeyFromLookup,
  authorizationEvidence,
} from '../domain/authorized-nfse';
import {
  AUTHORIZATION_PROBLEM,
  IssuanceOperation,
  OperationView,
} from '../domain/issuance.types';
import {
  isConfirmedRuleRejection,
  isReconcilable,
  toOperationView,
} from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';
import { NFSE_GATEWAY, NfseGateway } from '../domain/ports/nfse.gateway';
import {
  OperationConsultation,
  PendingOperations,
} from '../domain/ports/pending-operations';

import { readinessFailure } from './issuance-failures';
import { OperationAccessService } from './operation-access.service';

@Injectable()
export class ReconcileOperationService implements PendingOperations {
  private readonly logger = new Logger(ReconcileOperationService.name);

  constructor(
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    @Inject(NFSE_GATEWAY) private readonly gateway: NfseGateway,
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    private readonly access: OperationAccessService,
  ) {}

  due(identity: KeyIdentity, limit: number): Promise<string[]> {
    return this.operations.dueForReconciliation(identity.contributorIds, limit);
  }

  async reconcile(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<OperationView> {
    return (await this.consult(operationId, identity)).view;
  }

  async consult(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<OperationConsultation> {
    const operation = await this.access.refreshForCaller(operationId, identity);
    if (!isReconcilable(operation.state)) {
      return { view: toOperationView(operation), unavailable: null };
    }

    const target: SefinTarget = {
      environment: operation.environment,
      credential: await this.credential(),
    };
    const claim = await this.operations.claimReconciliation(
      operation.id,
      RECONCILIATION_POLICY,
    );
    const unavailable =
      claim === RECONCILIATION_CLAIM.CLAIMED
        ? await this.lookUpAuthorization(operation, target)
        : null;

    return {
      view: toOperationView(
        await this.access.refreshForCaller(operationId, identity),
      ),
      unavailable,
    };
  }

  private async credential(): Promise<SefinTarget['credential']> {
    try {
      return await this.settings.credential();
    } catch (error) {
      throw readinessFailure(error);
    }
  }

  private async lookUpAuthorization(
    operation: IssuanceOperation,
    target: SefinTarget,
  ): Promise<string | null> {
    try {
      const lookup = await this.gateway.findDps(target, operation.dpsId);
      await this.operations.recordAnsweredLookup(operation.id);

      const rejectionCode = operation.governmentCode;
      if (isConfirmedRuleRejection(operation, lookup) && rejectionCode) {
        await this.operations.reconcileRejected(operation.id, rejectionCode);
        return null;
      }

      const accessKey = accessKeyFromLookup(lookup);
      if (!accessKey) return null;

      const retrieved = await this.gateway.retrieveNfse(target, accessKey);
      const { authorized, problem } = authorizationEvidence(
        retrieved,
        operation.dpsId,
      );
      if (authorized?.accessKey === accessKey) {
        await this.operations.reconcileAuthorized(operation.id, authorized);
        return null;
      }

      this.logger.warn(
        `Authorization not confirmed: ${problem ?? AUTHORIZATION_PROBLEM.ACCESS_KEY_MISMATCH}`,
      );
      return null;
    } catch (error) {
      if (!isGovernmentUnavailable(error)) throw error;

      const reason = unavailabilityReason(error);
      this.logger.warn(`Reconciliation lookup failed: ${reason}`);
      return reason;
    }
  }
}
