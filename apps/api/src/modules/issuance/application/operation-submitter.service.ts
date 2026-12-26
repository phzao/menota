import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import { allowsTransmission } from '@shared/operations/discard';
import { leaseDurationMs } from '@shared/operations/operation-policy';
import { TlsCredential, TransportError } from '@shared/sefin/mtls-client.port';
import { NfseSnapshot } from '@shared/settings/nfse-settings.port';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  AUTHORIZATION_PROBLEM,
  CATEGORY,
  ClaimedOperation,
  Classification,
  FOLLOW_UP,
  ISSUANCE_ERROR,
  IssuanceError,
  IssuanceOperation,
  OUTCOME,
} from '../domain/issuance.types';
import { isSignedDocumentIntact } from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';
import { NFSE_GATEWAY, NfseGateway } from '../domain/ports/nfse.gateway';
import { classifySubmission } from '../domain/response-classifier';

import { OperationAccessService } from './operation-access.service';

const TRANSPORT_UNCERTAINTY: Classification = {
  outcome: OUTCOME.UNCERTAIN,
  category: CATEGORY.TRANSPORT,
  followUp: FOLLOW_UP.RECONCILE,
  governmentCode: null,
};

@Injectable()
export class OperationSubmitter {
  private readonly logger = new Logger(OperationSubmitter.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    @Inject(NFSE_GATEWAY) private readonly gateway: NfseGateway,
    private readonly access: OperationAccessService,
  ) {}

  async submit(
    operation: IssuanceOperation,
    identity: KeyIdentity,
    snapshot: Pick<NfseSnapshot, 'certificate' | 'configurationRevision'>,
  ): Promise<IssuanceOperation> {
    const { certificate, configurationRevision } = snapshot;
    if (!isSignedDocumentIntact(operation)) {
      throw new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
    }
    if (
      !allowsTransmission(
        operation.transmitCertificateDigest,
        certificate.digest,
      )
    ) {
      throw new IssuanceError(ISSUANCE_ERROR.CERTIFICATE_CHANGED);
    }

    const claimed = await this.operations.claim({
      operationId: operation.id,
      apiKeyId: identity.id,
      leaseMs: this.leaseMs(),
      configurationRevision,
    });

    if (!claimed) return this.access.current(operation.id);
    if (!(await this.renewLease(claimed))) {
      this.logger.warn('Submission lease lost before transmission');
      await this.operations.recoverExpired(operation.id);
      return this.access.current(operation.id);
    }

    const finished = await this.transmit(claimed, certificate);

    return finished ?? this.access.current(operation.id);
  }

  private leaseMs(): number {
    return leaseDurationMs(this.config.nfse.timeoutMs);
  }

  private renewLease(claimed: ClaimedOperation): Promise<boolean> {
    return this.operations.renewLease({
      operationId: claimed.operation.id,
      owner: claimed.owner,
      attemptNumber: claimed.operation.attemptNumber,
      leaseExpiresAt: claimed.leaseExpiresAt,
      leaseMs: this.leaseMs(),
    });
  }

  private async transmit(
    claimed: ClaimedOperation,
    credential: TlsCredential,
  ): Promise<IssuanceOperation | null> {
    const completion = {
      operationId: claimed.operation.id,
      owner: claimed.owner,
      attemptNumber: claimed.operation.attemptNumber,
    };

    try {
      const response = await this.gateway.submitDps(
        { environment: claimed.operation.environment, credential },
        claimed.signedXml,
      );
      const { classification, authorized, problem } = classifySubmission(
        response,
        claimed.operation.dpsId,
      );
      if (problem === AUTHORIZATION_PROBLEM.DPS_MISMATCH) {
        this.logger.warn(`Authorization not confirmed: ${problem}`);
      }

      return await this.operations.finish({
        ...completion,
        classification,
        httpStatus: response.status,
        authorized,
      });
    } catch (error) {
      if (!(error instanceof TransportError)) throw error;

      this.logger.warn(`Submission outcome unknown: ${error.code}`);

      return this.operations.finish({
        ...completion,
        classification: TRANSPORT_UNCERTAINTY,
        httpStatus: null,
        authorized: null,
      });
    }
  }
}
