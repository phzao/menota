import { Inject, Injectable } from '@nestjs/common';

import { NfseEnvironment } from '@config/app-config';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import { CertificateMaterial } from '@shared/certificate/certificate.port';
import {
  allowsTransmission,
  DISCARD_REASON,
  DiscardReason,
} from '@shared/operations/discard';
import {
  isReadinessError,
  NFSE_SETTINGS,
  NfseSettingsProvider,
  NfseSnapshot,
} from '@shared/settings/nfse-settings.port';

import {
  CERTIFICATE_CHANGE_ACTION,
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceOperation,
  OperationView,
} from '../domain/issuance.types';
import { toOperationView } from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';

import { CertificateChangeCommand } from './issuance.commands';
import { readinessFailure } from './issuance-failures';
import { OperationAccessService } from './operation-access.service';
import { OperationSubmitter } from './operation-submitter.service';

function isBlockedByCertificate(
  operation: IssuanceOperation,
  certificate: CertificateMaterial,
): boolean {
  return (
    operation.state === ISSUANCE_STATE.SIGNED &&
    !allowsTransmission(operation.transmitCertificateDigest, certificate.digest)
  );
}

@Injectable()
export class CertificateChangeService {
  constructor(
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    private readonly access: OperationAccessService,
    private readonly submitter: OperationSubmitter,
  ) {}

  async resolve(command: CertificateChangeCommand): Promise<OperationView> {
    if (!hasPermission(command.identity, PERMISSION.RESOLVE_OPERATIONS)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    const operation = await this.access.findForCaller(
      command.operationId,
      command.identity,
    );
    return command.action === CERTIFICATE_CHANGE_ACTION.DISCARD
      ? this.discard(operation, command)
      : this.transmit(operation, command);
  }

  private async discard(
    operation: IssuanceOperation,
    command: CertificateChangeCommand,
  ): Promise<OperationView> {
    const reason = await this.discardReason(operation);
    if (!reason) throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);

    return toOperationView(
      await this.operations.discardUnsent({
        operationId: operation.id,
        apiKeyId: command.identity.id,
        evidence: command.evidence,
        state: operation.state,
        reason,
      }),
    );
  }

  private async transmit(
    operation: IssuanceOperation,
    command: CertificateChangeCommand,
  ): Promise<OperationView> {
    const snapshot = await this.transmissionSnapshot(operation.environment);
    if (!isBlockedByCertificate(operation, snapshot.certificate)) {
      throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);
    }

    const accepted = await this.operations.acceptCertificate({
      operationId: operation.id,
      apiKeyId: command.identity.id,
      evidence: command.evidence,
      certificateDigest: snapshot.certificate.digest,
    });
    return toOperationView(
      await this.submitter.submit(accepted, command.identity, snapshot),
    );
  }

  private async transmissionSnapshot(
    environment: NfseEnvironment,
  ): Promise<NfseSnapshot> {
    try {
      return await this.settings.snapshotFor(environment);
    } catch (error) {
      throw readinessFailure(error);
    }
  }

  private async discardReason(
    operation: IssuanceOperation,
  ): Promise<DiscardReason | null> {
    if (operation.state === ISSUANCE_STATE.ALLOCATED) {
      return DISCARD_REASON.ALLOCATION_DISCARDED;
    }
    if (operation.state !== ISSUANCE_STATE.SIGNED) return null;

    const certificate = await this.currentCertificate();
    return certificate && isBlockedByCertificate(operation, certificate)
      ? DISCARD_REASON.CERTIFICATE_CHANGED
      : DISCARD_REASON.SIGNED_DISCARDED;
  }

  // A discard must work even while no certificate can be loaded.
  private async currentCertificate(): Promise<CertificateMaterial | null> {
    try {
      return await this.settings.credential();
    } catch (error) {
      if (isReadinessError(error)) return null;
      throw error;
    }
  }
}
