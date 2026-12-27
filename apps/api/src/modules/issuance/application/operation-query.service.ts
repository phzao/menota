import { Inject, Injectable } from '@nestjs/common';

import { NfseEnvironment } from '@config/app-config';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { isInvalidAuthorizedDocument } from '@modules/danfse/domain/danfse-xml';
import {
  DANFSE_GENERATOR,
  DanfseGenerator,
} from '@modules/danfse/domain/ports/danfse-generator';

import {
  SIMILAR_ISSUANCE_LIMIT,
  SIMILAR_ISSUANCE_WINDOW_HOURS,
} from '../domain/issuance.constants';
import {
  AttemptView,
  CancellationView,
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceOperation,
  IssuanceState,
  LISTED_STATUS,
  OperationPage,
  OperationStatusFilter,
  OperationView,
  PENDING_FILTER,
  SimilarOperations,
} from '../domain/issuance.types';
import { listedStatus, toOperationView } from '../domain/operation-rules';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';

import { OperationAccessService } from './operation-access.service';

export const OPERATION_PAGE_SIZE = 50;

export interface OperationListFilter {
  from: Date | null;
  to: Date | null;
  takerDocument: string | null;
  status: OperationStatusFilter | null;
  page: number;
}

export interface SimilarOperationsFilter {
  contributorId: string;
  environment: NfseEnvironment;
  takerDocument: string;
  serviceAmount: string;
  idempotencyKey: string | null;
}

@Injectable()
export class OperationQueryService {
  constructor(
    @Inject(DANFSE_GENERATOR) private readonly danfse: DanfseGenerator,
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    private readonly access: OperationAccessService,
  ) {}

  async get(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<OperationView> {
    const [view] = await this.views([
      await this.access.refreshForCaller(operationId, identity),
    ]);
    return view;
  }

  async getByIdempotencyKey(
    idempotencyKey: string,
    identity: KeyIdentity,
  ): Promise<OperationView> {
    const operation = await this.operations.findByIdempotency(
      identity.id,
      idempotencyKey,
    );
    if (!operation) throw new IssuanceError(ISSUANCE_ERROR.NOT_FOUND);

    return this.get(operation.id, identity);
  }

  async similar(
    filter: SimilarOperationsFilter,
    identity: KeyIdentity,
  ): Promise<SimilarOperations> {
    const { idempotencyKey, ...criteria } = filter;
    if (!identity.contributorIds.includes(criteria.contributorId)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    const operations = await this.operations.findSimilar({
      ...criteria,
      windowHours: SIMILAR_ISSUANCE_WINDOW_HOURS,
      limit: SIMILAR_ISSUANCE_LIMIT,
      excluded: idempotencyKey
        ? { apiKeyId: identity.id, idempotencyKey }
        : null,
    });
    const views = await this.views(operations);

    return {
      windowHours: SIMILAR_ISSUANCE_WINDOW_HOURS,
      items: views.map((view) => ({ ...view, status: listedStatus(view) })),
    };
  }

  async list(
    identity: KeyIdentity,
    filter: OperationListFilter,
  ): Promise<OperationPage> {
    const { status } = filter;
    const cancelledOnly = status === LISTED_STATUS.CANCELLED;
    const pendingOnly = status === PENDING_FILTER;
    const state: IssuanceState | null =
      status === null ||
      status === LISTED_STATUS.CANCELLED ||
      status === PENDING_FILTER
        ? null
        : status;
    const result = await this.operations.list({
      contributorIds: identity.contributorIds,
      from: filter.from,
      to: filter.to,
      takerDocument: filter.takerDocument,
      state,
      cancelledOnly,
      pendingOnly,
      offset: (filter.page - 1) * OPERATION_PAGE_SIZE,
      limit: OPERATION_PAGE_SIZE,
    });
    const views = await this.views(result.operations);

    return {
      items: views.map((view) => ({ ...view, status: listedStatus(view) })),
      page: filter.page,
      pageSize: OPERATION_PAGE_SIZE,
      total: result.total,
    };
  }

  async xml(operationId: string, identity: KeyIdentity): Promise<string> {
    const operation = await this.access.findForCaller(operationId, identity);
    if (operation.state !== ISSUANCE_STATE.AUTHORIZED || !operation.nfseXml) {
      throw new IssuanceError(ISSUANCE_ERROR.XML_UNAVAILABLE);
    }
    return operation.nfseXml;
  }

  async attempts(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<AttemptView[]> {
    const operation = await this.access.findForCaller(operationId, identity);
    const attempts = await this.operations.attempts(operation.id);
    return attempts.map((attempt) => ({
      ...attempt,
      startedAt: attempt.startedAt.toISOString(),
      finishedAt: attempt.finishedAt?.toISOString() ?? null,
    }));
  }

  async getDanfse(operationId: string, identity: KeyIdentity): Promise<Buffer> {
    const operation = await this.access.findForCaller(operationId, identity);
    const { nfseXml, nfseAccessKey } = operation;

    if (
      operation.state !== ISSUANCE_STATE.AUTHORIZED ||
      !nfseXml ||
      !nfseAccessKey
    ) {
      throw new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
    }

    try {
      return await this.danfse.generate(nfseXml, nfseAccessKey);
    } catch (error) {
      if (isInvalidAuthorizedDocument(error)) {
        throw new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
      }
      throw error;
    }
  }

  private async views(
    operations: readonly IssuanceOperation[],
  ): Promise<OperationView[]> {
    const records = await this.operations.cancellations(
      operations.map((operation) => operation.id),
    );
    const cancellations = new Map<string, CancellationView>(
      records.map(({ operationId, eventId, state }) => [
        operationId,
        { eventId, state },
      ]),
    );
    return operations.map((operation) =>
      toOperationView(operation, cancellations.get(operation.id) ?? null),
    );
  }
}
