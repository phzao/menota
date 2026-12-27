import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';

import { NFSE_ENVIRONMENTS, NfseEnvironment } from '@config/app-config';

import { Database, DatabaseConnection } from '@shared/db/database.module';
import {
  holdsLease,
  leaseDeadline,
  leaseEnd,
  renewedLeaseEnd,
} from '@shared/db/lease.sql';
import { isUniqueViolation } from '@shared/db/postgres-errors';
import {
  answeredLookup,
  nextReconciliationAt,
  readyForAttention,
  reconciliationDue,
} from '@shared/db/reconciliation.sql';
import {
  IDEMPOTENCY_CONSTRAINT,
  nfseAttempts,
  nfseEnvironmentCounters,
  nfseEvents,
  nfseOperations,
  nfseResolutions,
  nfseSharedCounters,
  notDiscarded,
} from '@shared/db/schema';
import { substitutionsOf } from '@shared/db/substitutions.sql';
import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';
import {
  ACCEPTED_EVENT_STATE,
  CANCELLATION_EVENT_TYPE as EVENT_TYPE_CANCELLATION,
  PENDING_EVENT_STATES,
} from '@shared/fiscal/fiscal-codes';
import {
  DISCARD_REASON,
  DISCARDED_STATE,
  toDiscardReason,
} from '@shared/operations/discard';
import {
  RECONCILIATION_CLAIM,
  ReconciliationClaim,
  ReconciliationPolicy,
} from '@shared/operations/operation-policy';
import {
  CONFIGURATION_CHANGED_DETAILS,
  RESTORE_IN_PROGRESS_DETAILS,
} from '@shared/settings/nfse-settings.port';
import {
  isConfiguredSeries,
  isCurrentRevision,
} from '@shared/settings/store/configuration-revision';
import { RestoreGate } from '@shared/settings/store/restore-gate';

import {
  MAX_DPS_NUMBER,
  SERIES_NOT_CONFIGURED_DETAILS,
} from '../domain/issuance.constants';
import {
  AuthorizedNfse,
  CATEGORY,
  ClaimedOperation,
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  ISSUANCE_STATES,
  IssuanceError,
  IssuanceOperation,
  IssuanceState,
  PENDING_OPERATION_STATES,
  REJECTION_REVIEW,
  RejectionReview,
  RESOLUTION_RECORD,
  SIMILAR_OPERATION_STATES,
} from '../domain/issuance.types';
import { stateAfterSubmission } from '../domain/operation-rules';
import { nfseNumberOf, OperationSummary } from '../domain/operation-summary';
import {
  AllocationRequest,
  AttemptRecord,
  CancellationRecord,
  CertificateChangeResolution,
  IssuanceRepository,
  LeaseRenewal,
  ManualResolution,
  OperationListQuery,
  OperationListResult,
  RejectionRecord,
  SignedDocument,
  SimilarOperationsQuery,
  SubmissionClaim,
  SubmissionCompletion,
  UnsentDiscard,
} from '../domain/ports/issuance.repository';
import {
  substitutionBlock,
  substitutionBlockDetails,
  SubstitutionRecord,
} from '../domain/substitution-rules';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type OperationRow = typeof nfseOperations.$inferSelect;

const FIRST_DPS_NUMBER = 1n;
const INITIAL_ATTEMPT_NUMBER = 0;
const UNSENT_STATES = [ISSUANCE_STATE.ALLOCATED, ISSUANCE_STATE.SIGNED];
const UNSENT_EVENT_STATES = ['pending', 'signed'];
const INITIAL_RECONCILIATION_COUNT = 0;

function toState(value: string): IssuanceState {
  const state = ISSUANCE_STATES.find((candidate) => candidate === value);
  if (!state) {
    throw new DataIntegrityError(DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_STATE);
  }
  return state;
}

function toEnvironment(value: string): NfseEnvironment {
  const environment = NFSE_ENVIRONMENTS.find(
    (candidate) => candidate === value,
  );
  if (!environment) {
    throw new DataIntegrityError(
      DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_ENVIRONMENT,
    );
  }
  return environment;
}

function toOperation(row: OperationRow): IssuanceOperation {
  return {
    id: row.id,
    contributorId: row.contributorId,
    apiKeyId: row.apiKeyId,
    requestSha256: row.requestSha256,
    originalRequestSha256: row.originalRequestSha256,
    replacesOperationId: row.replacesOperationId,
    series: row.series,
    dpsNumber: row.dpsNumber,
    dpsId: row.dpsId,
    layout: row.layout,
    environment: toEnvironment(row.environment),
    state: toState(row.state),
    signedXml: row.signedXml,
    signedXmlSha256: row.signedXmlSha256,
    transmitCertificateDigest: row.transmitCertificateDigest,
    discardReason: toDiscardReason(row.discardReason),
    nfseXml: row.nfseXml,
    nfseAccessKey: row.nfseAccessKey,
    governmentCode: row.governmentCode,
    lastCategory: row.lastCategory,
    attemptNumber: row.attemptNumber,
    reconciliationCount: row.reconciliationCount,
    summary: {
      takerDocument: row.takerDocument,
      takerName: row.takerName,
      serviceAmount: row.serviceAmount,
      issuedAt: row.issuedAt,
      serviceDescription: row.serviceDescription,
    },
    nfseNumber: row.nfseNumber,
    updatedAt: row.updatedAt,
  };
}

function summaryColumns(summary: OperationSummary) {
  return {
    takerDocument: summary.takerDocument,
    takerName: summary.takerName,
    serviceAmount: summary.serviceAmount,
    issuedAt: summary.issuedAt,
    serviceDescription: summary.serviceDescription,
  };
}

@Injectable()
export class DrizzleIssuanceRepository implements IssuanceRepository {
  constructor(
    private readonly connection: DatabaseConnection,
    private readonly gate: RestoreGate,
  ) {}

  async findOperation(id: string): Promise<IssuanceOperation | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseOperations)
      .where(eq(nfseOperations.id, id))
      .limit(1);

    return rows[0] ? toOperation(rows[0]) : null;
  }

  async findByIdempotency(
    apiKeyId: string,
    idempotencyKey: string,
  ): Promise<IssuanceOperation | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.apiKeyId, apiKeyId),
          eq(nfseOperations.clientIdempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    return rows[0] ? toOperation(rows[0]) : null;
  }

  async allocate(request: AllocationRequest): Promise<IssuanceOperation> {
    try {
      return await this.connection.db.transaction(async (tx) => {
        await this.assertNotRestoring(tx);
        if (
          request.seriesFromSettings &&
          !(await isConfiguredSeries(tx, request.series))
        ) {
          return await this.numberedBefore(tx, request);
        }
        if (request.replacesOperationId) {
          const original = await tx
            .select({ id: nfseOperations.id })
            .from(nfseOperations)
            .where(
              and(
                eq(nfseOperations.id, request.replacesOperationId),
                eq(nfseOperations.contributorId, request.contributorId),
                eq(nfseOperations.environment, request.environment),
                eq(nfseOperations.state, ISSUANCE_STATE.AUTHORIZED),
              ),
            )
            .limit(1)
            .for('update');

          const cancellation = original[0]
            ? await tx
                .select({ id: nfseEvents.id })
                .from(nfseEvents)
                .where(
                  and(
                    eq(nfseEvents.operationId, original[0].id),
                    notDiscarded(nfseEvents.state),
                  ),
                )
                .limit(1)
            : [];

          if (!original[0] || cancellation[0]) {
            throw new IssuanceError(ISSUANCE_ERROR.OPERATION_CONFLICT);
          }
          await this.assertSubstitutable(tx, original[0].id, request);
        }

        const dpsNumber = await this.nextDpsNumber(tx, request);

        const rows = await tx
          .insert(nfseOperations)
          .values({
            contributorId: request.contributorId,
            apiKeyId: request.apiKeyId,
            clientIdempotencyKey: request.idempotencyKey,
            requestSha256: request.requestSha256,
            originalRequestSha256: request.originalRequestSha256,
            replacesOperationId: request.replacesOperationId,
            series: request.series,
            dpsNumber,
            dpsId: request.dpsIdFor(dpsNumber),
            layout: request.layout,
            environment: request.environment,
            state: ISSUANCE_STATE.ALLOCATED,
            attemptNumber: INITIAL_ATTEMPT_NUMBER,
            reconciliationCount: INITIAL_RECONCILIATION_COUNT,
            ...summaryColumns(request.summary),
          })
          .returning();

        return toOperation(rows[0]);
      });
    } catch (error) {
      const replacementConflict = isUniqueViolation(
        error,
        'nfse_operation_replaces_unique',
      );
      if (
        !replacementConflict &&
        !isUniqueViolation(error, IDEMPOTENCY_CONSTRAINT)
      ) {
        throw error;
      }

      const existing = await this.findByIdempotency(
        request.apiKeyId,
        request.idempotencyKey,
      );
      if (!existing) {
        if (replacementConflict) {
          throw new IssuanceError(ISSUANCE_ERROR.OPERATION_CONFLICT);
        }
        throw error;
      }

      return existing;
    }
  }

  async saveSigned(input: SignedDocument): Promise<IssuanceOperation | null> {
    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      return tx
        .update(nfseOperations)
        .set({
          state: ISSUANCE_STATE.SIGNED,
          signedXml: input.signedXml,
          signedXmlSha256: input.sha256,
          transmitCertificateDigest: input.certificateDigest,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, input.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.ALLOCATED),
          ),
        )
        .returning();
    });

    return rows[0] ? toOperation(rows[0]) : null;
  }

  async claim(claim: SubmissionClaim): Promise<ClaimedOperation | null> {
    const owner = randomUUID();

    return this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      if (!(await isCurrentRevision(tx, claim.configurationRevision))) {
        throw new IssuanceError(
          ISSUANCE_ERROR.NOT_READY,
          CONFIGURATION_CHANGED_DETAILS,
        );
      }
      if (await this.discardIfOriginalCancelled(tx, claim.operationId)) {
        return null;
      }

      const rows = await tx
        .update(nfseOperations)
        .set({
          state: ISSUANCE_STATE.SUBMITTING,
          leaseOwner: owner,
          attemptNumber: sql`${nfseOperations.attemptNumber} + 1`,
          leaseExpiresAt: leaseEnd(claim.leaseMs),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, claim.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.SIGNED),
          ),
        )
        .returning({
          ...getTableColumns(nfseOperations),
          leaseDeadline: leaseDeadline(nfseOperations),
        });

      const row = rows[0];
      if (!row) return null;
      if (!row.signedXml) {
        throw new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
      }

      await tx.insert(nfseAttempts).values({
        operationId: claim.operationId,
        apiKeyId: claim.apiKeyId,
        attemptNumber: row.attemptNumber,
        owner,
      });

      return {
        operation: toOperation(row),
        owner,
        leaseExpiresAt: row.leaseDeadline,
        signedXml: row.signedXml,
      };
    });
  }

  async renewLease(renewal: LeaseRenewal): Promise<boolean> {
    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      return tx
        .update(nfseOperations)
        .set({
          leaseExpiresAt: renewedLeaseEnd(nfseOperations, renewal.leaseMs),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, renewal.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.SUBMITTING),
            eq(nfseOperations.attemptNumber, renewal.attemptNumber),
            holdsLease(nfseOperations, renewal),
          ),
        )
        .returning({ id: nfseOperations.id });
    });

    return rows.length > 0;
  }

  async finish(
    completion: SubmissionCompletion,
  ): Promise<IssuanceOperation | null> {
    const { classification, authorized } = completion;
    const nextState = stateAfterSubmission(classification, authorized);

    return this.connection.db.transaction(async (tx) => {
      const rows = await tx
        .update(nfseOperations)
        .set({
          state: nextState,
          leaseOwner: null,
          leaseExpiresAt: null,
          governmentCode: classification.governmentCode,
          lastCategory: classification.category,
          nfseXml: authorized?.xml ?? null,
          nfseAccessKey: authorized?.accessKey ?? null,
          nfseNumber: nfseNumberOf(authorized?.xml ?? null),
          nextReconciliationAt:
            nextState === ISSUANCE_STATE.UNCERTAIN
              ? sql`clock_timestamp()`
              : null,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, completion.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.SUBMITTING),
            eq(nfseOperations.leaseOwner, completion.owner),
            eq(nfseOperations.attemptNumber, completion.attemptNumber),
          ),
        )
        .returning();

      if (!rows[0]) return null;

      await tx
        .update(nfseAttempts)
        .set({
          httpStatus: completion.httpStatus,
          governmentCode: classification.governmentCode,
          outcome: classification.outcome,
          category: classification.category,
          followUp: classification.followUp,
          finishedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseAttempts.operationId, completion.operationId),
            eq(nfseAttempts.attemptNumber, completion.attemptNumber),
            eq(nfseAttempts.owner, completion.owner),
          ),
        );

      return toOperation(rows[0]);
    });
  }

  async recoverExpired(operationId: string): Promise<void> {
    await this.connection.db
      .update(nfseOperations)
      .set({
        state: ISSUANCE_STATE.UNCERTAIN,
        leaseOwner: null,
        leaseExpiresAt: null,
        nextReconciliationAt: sql`clock_timestamp()`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseOperations.id, operationId),
          eq(nfseOperations.state, ISSUANCE_STATE.SUBMITTING),
          lt(nfseOperations.leaseExpiresAt, sql`clock_timestamp()`),
        ),
      );
  }

  async claimReconciliation(
    operationId: string,
    policy: ReconciliationPolicy,
  ): Promise<ReconciliationClaim> {
    return this.connection.db.transaction(async (tx) => {
      const attention = await tx
        .update(nfseOperations)
        .set({
          state: ISSUANCE_STATE.NEEDS_ATTENTION,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.UNCERTAIN),
            readyForAttention(nfseOperations, policy),
          ),
        )
        .returning({ id: nfseOperations.id });
      if (attention[0]) return RECONCILIATION_CLAIM.ATTENTION;

      const claimed = await tx
        .update(nfseOperations)
        .set({
          nextReconciliationAt: nextReconciliationAt(policy),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, operationId),
            inArray(nfseOperations.state, [
              ISSUANCE_STATE.UNCERTAIN,
              ISSUANCE_STATE.NEEDS_ATTENTION,
            ]),
            reconciliationDue(nfseOperations),
          ),
        )
        .returning({ id: nfseOperations.id });

      return claimed[0]
        ? RECONCILIATION_CLAIM.CLAIMED
        : RECONCILIATION_CLAIM.NOT_DUE;
    });
  }

  async recordAnsweredLookup(operationId: string): Promise<void> {
    await this.connection.db
      .update(nfseOperations)
      .set({
        reconciliationCount: answeredLookup(nfseOperations),
        updatedAt: sql`clock_timestamp()`,
      })
      .where(eq(nfseOperations.id, operationId));
  }

  async reconcileAuthorized(
    operationId: string,
    authorized: AuthorizedNfse,
  ): Promise<IssuanceOperation | null> {
    const rows = await this.connection.db
      .update(nfseOperations)
      .set({
        state: ISSUANCE_STATE.AUTHORIZED,
        nfseXml: authorized.xml,
        nfseAccessKey: authorized.accessKey,
        nfseNumber: nfseNumberOf(authorized.xml),
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseOperations.id, operationId),
          inArray(nfseOperations.state, [
            ISSUANCE_STATE.UNCERTAIN,
            ISSUANCE_STATE.NEEDS_ATTENTION,
          ]),
        ),
      )
      .returning();

    return rows[0] ? toOperation(rows[0]) : null;
  }

  async reconcileRejected(
    operationId: string,
    governmentCode: string,
  ): Promise<IssuanceOperation | null> {
    const rows = await this.connection.db
      .update(nfseOperations)
      .set({
        state: ISSUANCE_STATE.REJECTED,
        governmentCode,
        lastCategory: CATEGORY.BUSINESS,
        nextReconciliationAt: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseOperations.id, operationId),
          eq(nfseOperations.state, ISSUANCE_STATE.UNCERTAIN),
          eq(nfseOperations.governmentCode, governmentCode),
        ),
      )
      .returning();

    return rows[0] ? toOperation(rows[0]) : null;
  }

  async resolveManually(
    resolution: ManualResolution,
  ): Promise<IssuanceOperation> {
    return this.connection.db.transaction(async (tx) => {
      const rows = await tx
        .update(nfseOperations)
        .set({
          state: resolution.outcome,
          nfseAccessKey: resolution.accessKey,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, resolution.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.NEEDS_ATTENTION),
          ),
        )
        .returning();

      if (!rows[0]) throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);

      await tx.insert(nfseResolutions).values({
        operationId: resolution.operationId,
        apiKeyId: resolution.apiKeyId,
        outcome: resolution.outcome,
        evidence: resolution.evidence,
      });

      return toOperation(rows[0]);
    });
  }

  async acceptCertificate(
    resolution: CertificateChangeResolution,
  ): Promise<IssuanceOperation> {
    return this.resolveSigned(
      resolution,
      { transmitCertificateDigest: resolution.certificateDigest },
      RESOLUTION_RECORD.CERTIFICATE_ACCEPTED,
    );
  }

  async discardUnsent(discard: UnsentDiscard): Promise<IssuanceOperation> {
    return this.connection.db.transaction(async (tx) => {
      const [row] = await tx
        .update(nfseOperations)
        .set({
          state: ISSUANCE_STATE.DISCARDED,
          discardReason: discard.reason,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseOperations.id, discard.operationId),
            eq(nfseOperations.state, discard.state),
            inArray(nfseOperations.state, UNSENT_STATES),
            eq(nfseOperations.attemptNumber, INITIAL_ATTEMPT_NUMBER),
          ),
        )
        .returning();
      if (!row) throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);

      await tx.insert(nfseResolutions).values({
        operationId: discard.operationId,
        apiKeyId: discard.apiKeyId,
        outcome: RESOLUTION_RECORD.DISCARDED,
        evidence: discard.evidence,
      });

      return toOperation(row);
    });
  }

  rejectionReview(operationId: string): Promise<RejectionReview | null> {
    return this.reviewOf(this.connection.db, operationId);
  }

  substitutions(originalOperationId: string): Promise<SubstitutionRecord[]> {
    return substitutionsOf(this.connection.db, originalOperationId);
  }

  async confirmRejection(review: RejectionRecord): Promise<IssuanceOperation> {
    return this.connection.db.transaction(async (tx) => {
      await this.lockOriginalOf(tx, review.operationId);
      const { operation, status } = await this.lockManualRejection(
        tx,
        review.operationId,
      );
      if (status === REJECTION_REVIEW.UNCONFIRMED) {
        await tx.insert(nfseResolutions).values({
          ...review,
          outcome: RESOLUTION_RECORD.REJECTION_CONFIRMED,
        });
      }

      return operation;
    });
  }

  async overrideRejection(
    review: RejectionRecord,
    authorized: AuthorizedNfse,
  ): Promise<IssuanceOperation> {
    return this.connection.db.transaction(async (tx) => {
      const originalId = await this.lockOriginalOf(tx, review.operationId);
      if (originalId) {
        await tx
          .select({ id: nfseOperations.id })
          .from(nfseOperations)
          .where(eq(nfseOperations.replacesOperationId, originalId))
          .orderBy(asc(nfseOperations.createdAt), asc(nfseOperations.id))
          .for('update');
      }
      await this.lockManualRejection(tx, review.operationId);
      if (originalId) await this.supersedeUnsent(tx, originalId, review);

      const [row] = await tx
        .update(nfseOperations)
        .set({
          state: ISSUANCE_STATE.AUTHORIZED,
          nfseXml: authorized.xml,
          nfseAccessKey: authorized.accessKey,
          nfseNumber: nfseNumberOf(authorized.xml),
          nextReconciliationAt: null,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(eq(nfseOperations.id, review.operationId))
        .returning();
      await tx.insert(nfseResolutions).values({
        ...review,
        outcome: RESOLUTION_RECORD.REJECTION_OVERRIDDEN,
      });

      return toOperation(row);
    });
  }

  async findSimilar(
    query: SimilarOperationsQuery,
  ): Promise<IssuanceOperation[]> {
    const acceptedCancellation = sql`EXISTS (SELECT 1 FROM ${nfseEvents} WHERE ${nfseEvents.operationId} = ${nfseOperations.id} AND ${nfseEvents.eventType} = ${EVENT_TYPE_CANCELLATION} AND ${nfseEvents.state} = ${ACCEPTED_EVENT_STATE})`;
    const rows = await this.connection.db
      .select()
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.contributorId, query.contributorId),
          eq(nfseOperations.environment, query.environment),
          eq(nfseOperations.takerDocument, query.takerDocument),
          eq(nfseOperations.serviceAmount, query.serviceAmount),
          inArray(nfseOperations.state, [...SIMILAR_OPERATION_STATES]),
          gt(
            nfseOperations.createdAt,
            sql`clock_timestamp() - (${query.windowHours} * interval '1 hour')`,
          ),
          sql`NOT ${acceptedCancellation}`,
          query.excluded
            ? or(
                ne(nfseOperations.apiKeyId, query.excluded.apiKeyId),
                ne(
                  nfseOperations.clientIdempotencyKey,
                  query.excluded.idempotencyKey,
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(nfseOperations.createdAt))
      .limit(query.limit);

    return rows.map(toOperation);
  }

  async list(query: OperationListQuery): Promise<OperationListResult> {
    if (query.contributorIds.length === 0) return { operations: [], total: 0 };

    const acceptedCancellation = sql`EXISTS (SELECT 1 FROM ${nfseEvents} WHERE ${nfseEvents.operationId} = ${nfseOperations.id} AND ${nfseEvents.eventType} = ${EVENT_TYPE_CANCELLATION} AND ${nfseEvents.state} = ${ACCEPTED_EVENT_STATE})`;
    const pendingCancellation = sql`EXISTS (SELECT 1 FROM ${nfseEvents} WHERE ${nfseEvents.operationId} = ${nfseOperations.id} AND ${nfseEvents.eventType} = ${EVENT_TYPE_CANCELLATION} AND ${inArray(nfseEvents.state, [...PENDING_EVENT_STATES])})`;
    const pendingCondition = or(
      inArray(nfseOperations.state, [...PENDING_OPERATION_STATES]),
      pendingCancellation,
    );
    const conditions = [
      inArray(nfseOperations.contributorId, [...query.contributorIds]),
      query.from ? gte(nfseOperations.issuedAt, query.from) : undefined,
      query.to ? lt(nfseOperations.issuedAt, query.to) : undefined,
      query.takerDocument
        ? eq(nfseOperations.takerDocument, query.takerDocument)
        : undefined,
      query.state ? eq(nfseOperations.state, query.state) : undefined,
      query.cancelledOnly ? acceptedCancellation : undefined,
      query.pendingOnly ? pendingCondition : undefined,
    ];
    const where = and(...conditions);

    const [rows, counted] = await Promise.all([
      this.connection.db
        .select()
        .from(nfseOperations)
        .where(where)
        .orderBy(
          sql`${nfseOperations.issuedAt} DESC NULLS LAST`,
          desc(nfseOperations.createdAt),
        )
        .limit(query.limit)
        .offset(query.offset),
      this.connection.db
        .select({ total: sql<string>`count(*)` })
        .from(nfseOperations)
        .where(where),
    ]);

    return {
      operations: rows.map(toOperation),
      total: Number(counted[0]?.total ?? 0),
    };
  }

  async attempts(operationId: string): Promise<AttemptRecord[]> {
    const rows = await this.connection.db
      .select()
      .from(nfseAttempts)
      .where(eq(nfseAttempts.operationId, operationId))
      .orderBy(nfseAttempts.attemptNumber);

    return rows.map((row) => ({
      attemptNumber: row.attemptNumber,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      httpStatus: row.httpStatus,
      governmentCode: row.governmentCode,
      outcome: row.outcome,
      category: row.category,
      followUp: row.followUp,
    }));
  }

  async cancellations(
    operationIds: readonly string[],
  ): Promise<CancellationRecord[]> {
    if (operationIds.length === 0) return [];

    const rows = await this.connection.db
      .select({
        operationId: nfseEvents.operationId,
        eventId: nfseEvents.id,
        state: nfseEvents.state,
      })
      .from(nfseEvents)
      .where(
        and(
          inArray(nfseEvents.operationId, [...operationIds]),
          eq(nfseEvents.eventType, EVENT_TYPE_CANCELLATION),
          notDiscarded(nfseEvents.state),
        ),
      );
    return rows;
  }

  async dueForReconciliation(
    contributorIds: readonly string[],
    limit: number,
  ): Promise<string[]> {
    if (contributorIds.length === 0) return [];

    const rows = await this.connection.db
      .select({ id: nfseOperations.id })
      .from(nfseOperations)
      .where(
        and(
          inArray(nfseOperations.contributorId, [...contributorIds]),
          inArray(nfseOperations.state, [
            ISSUANCE_STATE.UNCERTAIN,
            ISSUANCE_STATE.NEEDS_ATTENTION,
          ]),
          reconciliationDue(nfseOperations),
        ),
      )
      .orderBy(nfseOperations.updatedAt)
      .limit(limit);
    return rows.map((row) => row.id);
  }

  async missingSummary(
    afterId: string | null,
    limit: number,
  ): Promise<IssuanceOperation[]> {
    const rows = await this.connection.db
      .select()
      .from(nfseOperations)
      .where(
        and(
          isNull(nfseOperations.issuedAt),
          isNotNull(nfseOperations.signedXml),
          afterId ? gt(nfseOperations.id, afterId) : undefined,
        ),
      )
      .orderBy(nfseOperations.id)
      .limit(limit);
    return rows.map(toOperation);
  }

  async saveSummary(
    operationId: string,
    summary: OperationSummary,
  ): Promise<void> {
    const operation = await this.findOperation(operationId);
    await this.connection.db
      .update(nfseOperations)
      .set({
        ...summaryColumns(summary),
        nfseNumber: nfseNumberOf(operation?.nfseXml ?? null),
      })
      .where(eq(nfseOperations.id, operationId));
  }

  // First lock of every transaction that creates or sends a document.
  private async assertNotRestoring(tx: Transaction): Promise<void> {
    if (!(await this.gate.allows(tx))) {
      throw new IssuanceError(
        ISSUANCE_ERROR.NOT_READY,
        RESTORE_IN_PROGRESS_DETAILS,
      );
    }
  }

  // A concurrent call with the same key may have used the previous series.
  // Only a new number is refused.
  private async numberedBefore(
    tx: Transaction,
    request: AllocationRequest,
  ): Promise<IssuanceOperation> {
    const [existing] = await tx
      .select()
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.apiKeyId, request.apiKeyId),
          eq(nfseOperations.clientIdempotencyKey, request.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) return toOperation(existing);

    throw new IssuanceError(
      ISSUANCE_ERROR.INVALID_INPUT,
      SERIES_NOT_CONFIGURED_DETAILS,
    );
  }

  // Runs under the lock of the original invoice.
  private async assertSubstitutable(
    tx: Transaction,
    originalId: string,
    request: AllocationRequest,
  ): Promise<void> {
    const substitutions = await substitutionsOf(tx, originalId);
    const repeated = substitutions.some(
      (record) =>
        record.apiKeyId === request.apiKeyId &&
        record.idempotencyKey === request.idempotencyKey,
    );
    // The idempotency index then returns the operation of this same request.
    if (repeated) return;

    const block = substitutionBlock(substitutions);
    if (block) {
      throw new IssuanceError(
        ISSUANCE_ERROR.OPERATION_CONFLICT,
        substitutionBlockDetails(block),
      );
    }
  }

  private async discardIfOriginalCancelled(
    tx: Transaction,
    operationId: string,
  ): Promise<boolean> {
    const [operation] = await tx
      .select({ replacesOperationId: nfseOperations.replacesOperationId })
      .from(nfseOperations)
      .where(eq(nfseOperations.id, operationId));
    const originalId = operation?.replacesOperationId;
    if (!originalId) return false;

    await tx
      .select({ id: nfseOperations.id })
      .from(nfseOperations)
      .where(eq(nfseOperations.id, originalId))
      .for('update');
    const [cancellation] = await tx
      .select({ id: nfseEvents.id })
      .from(nfseEvents)
      .where(
        and(
          eq(nfseEvents.operationId, originalId),
          notDiscarded(nfseEvents.state),
        ),
      )
      .limit(1);
    if (!cancellation) return false;

    await tx
      .update(nfseOperations)
      .set({
        state: ISSUANCE_STATE.DISCARDED,
        discardReason: DISCARD_REASON.ORIGINAL_CANCELLED,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseOperations.id, operationId),
          eq(nfseOperations.state, ISSUANCE_STATE.SIGNED),
        ),
      );
    return true;
  }

  private async lockOriginalOf(
    tx: Transaction,
    operationId: string,
  ): Promise<string | null> {
    const [operation] = await tx
      .select({ originalId: nfseOperations.replacesOperationId })
      .from(nfseOperations)
      .where(eq(nfseOperations.id, operationId));
    if (!operation?.originalId) return null;

    await tx
      .select({ id: nfseOperations.id })
      .from(nfseOperations)
      .where(eq(nfseOperations.id, operation.originalId))
      .for('update');
    return operation.originalId;
  }

  private async lockManualRejection(
    tx: Transaction,
    operationId: string,
  ): Promise<{ operation: IssuanceOperation; status: RejectionReview }> {
    const [row] = await tx
      .select()
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.id, operationId),
          eq(nfseOperations.state, ISSUANCE_STATE.REJECTED),
        ),
      )
      .for('update');
    const status = row ? await this.reviewOf(tx, operationId) : null;
    if (!row || !status) {
      throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);
    }

    return { operation: toOperation(row), status };
  }

  private async reviewOf(
    executor: Pick<Database, 'select'>,
    operationId: string,
  ): Promise<RejectionReview | null> {
    const records = await executor
      .select({ outcome: nfseResolutions.outcome })
      .from(nfseResolutions)
      .where(
        and(
          eq(nfseResolutions.operationId, operationId),
          isNull(nfseResolutions.eventId),
        ),
      );
    const outcomes = new Set(records.map((record) => record.outcome));
    if (!outcomes.has(ISSUANCE_STATE.REJECTED)) return null;

    return outcomes.has(RESOLUTION_RECORD.REJECTION_CONFIRMED)
      ? REJECTION_REVIEW.CONFIRMED
      : REJECTION_REVIEW.UNCONFIRMED;
  }

  // Only documents that were never transmitted can give way.
  private async supersedeUnsent(
    tx: Transaction,
    originalId: string,
    review: RejectionRecord,
  ): Promise<void> {
    const substitutions = await tx
      .update(nfseOperations)
      .set({
        state: ISSUANCE_STATE.DISCARDED,
        discardReason: DISCARD_REASON.REPLACEMENT_SUPERSEDED,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseOperations.replacesOperationId, originalId),
          inArray(nfseOperations.state, UNSENT_STATES),
          eq(nfseOperations.attemptNumber, INITIAL_ATTEMPT_NUMBER),
        ),
      )
      .returning({ id: nfseOperations.id });
    const events = await tx
      .update(nfseEvents)
      .set({
        state: DISCARDED_STATE,
        discardReason: DISCARD_REASON.ORIGINAL_REPLACED,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseEvents.operationId, originalId),
          inArray(nfseEvents.state, UNSENT_EVENT_STATES),
          eq(nfseEvents.attemptNumber, INITIAL_ATTEMPT_NUMBER),
        ),
      )
      .returning({ id: nfseEvents.id });

    const record = {
      apiKeyId: review.apiKeyId,
      outcome: RESOLUTION_RECORD.DISCARDED,
      evidence: `Superseded by the authorization of operation ${review.operationId}`,
    };
    const records = [
      ...substitutions.map(({ id }) => ({ ...record, operationId: id })),
      ...events.map(({ id }) => ({
        ...record,
        operationId: originalId,
        eventId: id,
      })),
    ];
    if (records.length > 0) await tx.insert(nfseResolutions).values(records);
  }

  private resolveSigned(
    resolution: CertificateChangeResolution,
    changes: Partial<typeof nfseOperations.$inferInsert>,
    outcome: string,
  ): Promise<IssuanceOperation> {
    return this.connection.db.transaction(async (tx) => {
      const [row] = await tx
        .update(nfseOperations)
        .set({ ...changes, updatedAt: sql`clock_timestamp()` })
        .where(
          and(
            eq(nfseOperations.id, resolution.operationId),
            eq(nfseOperations.state, ISSUANCE_STATE.SIGNED),
            ne(
              nfseOperations.transmitCertificateDigest,
              resolution.certificateDigest,
            ),
          ),
        )
        .returning();
      if (!row) throw new IssuanceError(ISSUANCE_ERROR.INVALID_TRANSITION);

      await tx.insert(nfseResolutions).values({
        operationId: resolution.operationId,
        apiKeyId: resolution.apiKeyId,
        outcome,
        evidence: resolution.evidence,
      });

      return toOperation(row);
    });
  }

  private async nextDpsNumber(
    tx: Transaction,
    request: Pick<
      AllocationRequest,
      'contributorId' | 'environment' | 'series'
    >,
  ): Promise<string> {
    const sharedNext = sql`(
      SELECT ${nfseSharedCounters.nextNumber} FROM ${nfseSharedCounters}
      WHERE ${and(
        eq(nfseSharedCounters.contributorId, request.contributorId),
        eq(nfseSharedCounters.series, request.series),
      )}
    )`;
    const firstNumber = sql`COALESCE(${sharedNext}, ${FIRST_DPS_NUMBER.toString()}::bigint)`;

    const rows = await tx
      .insert(nfseEnvironmentCounters)
      .values({
        contributorId: request.contributorId,
        environment: request.environment,
        series: request.series,
        nextNumber: sql`${firstNumber} + 1`,
      })
      .onConflictDoUpdate({
        target: [
          nfseEnvironmentCounters.contributorId,
          nfseEnvironmentCounters.environment,
          nfseEnvironmentCounters.series,
        ],
        set: { nextNumber: sql`${nfseEnvironmentCounters.nextNumber} + 1` },
      })
      .returning({ nextNumber: nfseEnvironmentCounters.nextNumber });

    const allocated = rows[0].nextNumber - 1n;
    if (allocated > MAX_DPS_NUMBER)
      throw new IssuanceError(ISSUANCE_ERROR.OPERATION_CONFLICT);

    return allocated.toString();
  }
}
