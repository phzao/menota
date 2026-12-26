import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { and, eq, getTableColumns, inArray, lt, ne, sql } from 'drizzle-orm';

import { Database, DatabaseConnection } from '@shared/db/database.module';
import {
  holdsLease,
  leaseDeadline,
  leaseEnd,
  renewedLeaseEnd,
} from '@shared/db/lease.sql';
import {
  answeredLookup,
  nextReconciliationAt,
  readyForAttention,
  reconciliationDue,
} from '@shared/db/reconciliation.sql';
import {
  nfseEvents,
  nfseOperations,
  nfseResolutions,
  notDiscarded,
} from '@shared/db/schema/nfse.schema';
import { substitutionsOf } from '@shared/db/substitutions.sql';
import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';
import { toDiscardReason } from '@shared/operations/discard';
import {
  RECONCILIATION_CLAIM,
  ReconciliationClaim,
  ReconciliationPolicy,
} from '@shared/operations/operation-policy';
import {
  CONFIGURATION_CHANGED_DETAILS,
  RESTORE_IN_PROGRESS_DETAILS,
} from '@shared/settings/nfse-settings.port';
import { isCurrentRevision } from '@shared/settings/store/configuration-revision';
import { RestoreGate } from '@shared/settings/store/restore-gate';

import {
  substitutionBlock,
  substitutionBlockDetails,
} from '@modules/issuance/domain/substitution-rules';

import { EVENT_ERROR, EventError } from '../domain/event-error';
import {
  EVENT_STATE,
  EVENT_STATES,
  EVENT_TYPE,
  EventState,
  FiscalEvent,
} from '../domain/events.types';
import {
  ConfirmedEvent,
  EventAllocation,
  EventCertificateAcceptance,
  EventClaim,
  EventCompletion,
  EventDiscard,
  EventLeaseRenewal,
  EventRepository,
  EventSubmissionClaim,
  SignedEvent,
} from '../domain/ports/event.repository';

type EventRow = typeof nfseEvents.$inferSelect;

const INITIAL_ATTEMPT_NUMBER = 0;
const UNSENT_STATES = [EVENT_STATE.PENDING, EVENT_STATE.SIGNED];
const INITIAL_RECONCILIATION_COUNT = 0;

function toState(value: string): EventState {
  const state = EVENT_STATES.find((candidate) => candidate === value);
  if (!state) {
    throw new DataIntegrityError(DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_STATE);
  }

  return state;
}

function toEvent(row: EventRow): FiscalEvent {
  return {
    id: row.id,
    operationId: row.operationId,
    contributorId: row.contributorId,
    apiKeyId: row.apiKeyId,
    accessKey: row.accessKey,
    requestHash: row.requestHash,
    idempotencyKey: row.idempotencyKey,
    state: toState(row.state),
    signedXml: row.signedXml,
    signedXmlHash: row.signedXmlHash,
    transmitCertificateDigest: row.transmitCertificateDigest,
    discardReason: toDiscardReason(row.discardReason),
    attemptNumber: row.attemptNumber,
    reconciliationCount: row.reconciliationCount,
    eventXml: row.eventXml,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class DrizzleEventRepository implements EventRepository {
  constructor(
    private readonly connection: DatabaseConnection,
    private readonly gate: RestoreGate,
  ) {}

  async find(id: string): Promise<FiscalEvent | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseEvents)
      .where(eq(nfseEvents.id, id))
      .limit(1);

    return rows[0] ? toEvent(rows[0]) : null;
  }

  async findCancellation(operationId: string): Promise<FiscalEvent | null> {
    const [row] = await this.connection.db
      .select()
      .from(nfseEvents)
      .where(
        and(
          eq(nfseEvents.operationId, operationId),
          eq(nfseEvents.eventType, EVENT_TYPE.CANCELLATION),
          notDiscarded(nfseEvents.state),
        ),
      )
      .limit(1);
    return row ? toEvent(row) : null;
  }

  async recordCancellation(input: ConfirmedEvent): Promise<FiscalEvent> {
    const [row] = await this.connection.db.transaction(async (tx) => {
      await tx
        .select({ id: nfseOperations.id })
        .from(nfseOperations)
        .where(eq(nfseOperations.id, input.operationId))
        .for('update');

      return tx
        .insert(nfseEvents)
        .values({
          ...input,
          eventType: EVENT_TYPE.CANCELLATION,
          state: EVENT_STATE.ACCEPTED,
          attemptNumber: INITIAL_ATTEMPT_NUMBER,
          reconciliationCount: INITIAL_RECONCILIATION_COUNT,
        })
        .onConflictDoUpdate({
          target: [nfseEvents.operationId, nfseEvents.eventType],
          targetWhere: notDiscarded(nfseEvents.state),
          set: {
            state: EVENT_STATE.ACCEPTED,
            eventXml: input.eventXml,
            leaseOwner: null,
            leaseExpiresAt: null,
            nextReconciliationAt: null,
            updatedAt: sql`clock_timestamp()`,
          },
          setWhere: and(
            eq(nfseEvents.accessKey, input.accessKey),
            eq(nfseEvents.contributorId, input.contributorId),
            sql`${nfseEvents.state} <> ${EVENT_STATE.ACCEPTED}`,
          ),
        })
        .returning();
    });
    if (row) return toEvent(row);

    const existing = await this.findCancellation(input.operationId);
    if (
      existing?.state !== EVENT_STATE.ACCEPTED ||
      existing.accessKey !== input.accessKey ||
      existing.contributorId !== input.contributorId
    ) {
      throw new EventError(EVENT_ERROR.OPERATION_CONFLICT);
    }
    return existing;
  }

  async findByIdempotency(
    apiKeyId: string,
    key: string,
  ): Promise<FiscalEvent | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseEvents)
      .where(
        and(
          eq(nfseEvents.apiKeyId, apiKeyId),
          eq(nfseEvents.idempotencyKey, key),
        ),
      )
      .limit(1);

    return rows[0] ? toEvent(rows[0]) : null;
  }

  async allocate(input: EventAllocation): Promise<FiscalEvent> {
    const existing = await this.findByIdempotency(
      input.apiKeyId,
      input.idempotencyKey,
    );
    if (existing) return existing;

    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      await tx
        .select({ id: nfseOperations.id })
        .from(nfseOperations)
        .where(eq(nfseOperations.id, input.operationId))
        .for('update');

      const block = substitutionBlock(
        await substitutionsOf(tx, input.operationId),
      );
      if (block) {
        throw new EventError(
          EVENT_ERROR.OPERATION_CONFLICT,
          substitutionBlockDetails(block),
        );
      }

      return tx
        .insert(nfseEvents)
        .values({
          operationId: input.operationId,
          contributorId: input.contributorId,
          apiKeyId: input.apiKeyId,
          accessKey: input.accessKey,
          idempotencyKey: input.idempotencyKey,
          requestHash: input.requestHash,
          eventType: EVENT_TYPE.CANCELLATION,
          state: EVENT_STATE.PENDING,
          attemptNumber: INITIAL_ATTEMPT_NUMBER,
          reconciliationCount: INITIAL_RECONCILIATION_COUNT,
        })
        .onConflictDoNothing()
        .returning();
    });
    if (rows[0]) return toEvent(rows[0]);

    const sameKey = await this.findByIdempotency(
      input.apiKeyId,
      input.idempotencyKey,
    );
    if (sameKey) return sameKey;

    throw new EventError(EVENT_ERROR.OPERATION_CONFLICT);
  }

  async saveSigned(input: SignedEvent): Promise<FiscalEvent | null> {
    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      return tx
        .update(nfseEvents)
        .set({
          signedXml: input.signedXml,
          signedXmlHash: input.sha256,
          transmitCertificateDigest: input.certificateDigest,
          state: EVENT_STATE.SIGNED,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, input.eventId),
            eq(nfseEvents.state, EVENT_STATE.PENDING),
          ),
        )
        .returning();
    });

    return rows[0] ? toEvent(rows[0]) : null;
  }

  async claim(input: EventSubmissionClaim): Promise<EventClaim | null> {
    const owner = randomUUID();
    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      if (!(await isCurrentRevision(tx, input.configurationRevision))) {
        throw new EventError(
          EVENT_ERROR.NOT_READY,
          CONFIGURATION_CHANGED_DETAILS,
        );
      }

      return tx
        .update(nfseEvents)
        .set({
          state: EVENT_STATE.SUBMITTING,
          attemptNumber: sql`${nfseEvents.attemptNumber} + 1`,
          leaseOwner: owner,
          leaseExpiresAt: leaseEnd(input.leaseMs),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, input.eventId),
            eq(nfseEvents.state, EVENT_STATE.SIGNED),
            sql`${nfseEvents.signedXml} IS NOT NULL`,
          ),
        )
        .returning({
          ...getTableColumns(nfseEvents),
          leaseDeadline: leaseDeadline(nfseEvents),
        });
    });

    const row = rows[0];
    if (!row || !row.signedXml) return null;

    return {
      event: toEvent(row),
      owner,
      leaseExpiresAt: row.leaseDeadline,
      signedXml: row.signedXml,
    };
  }

  async renewLease(renewal: EventLeaseRenewal): Promise<boolean> {
    const rows = await this.connection.db.transaction(async (tx) => {
      await this.assertNotRestoring(tx);
      return tx
        .update(nfseEvents)
        .set({
          leaseExpiresAt: renewedLeaseEnd(nfseEvents, renewal.leaseMs),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, renewal.eventId),
            eq(nfseEvents.state, EVENT_STATE.SUBMITTING),
            eq(nfseEvents.attemptNumber, renewal.attemptNumber),
            holdsLease(nfseEvents, renewal),
          ),
        )
        .returning({ id: nfseEvents.id });
    });

    return rows.length > 0;
  }

  async finish(input: EventCompletion): Promise<FiscalEvent | null> {
    const state = input.eventXml ? EVENT_STATE.ACCEPTED : EVENT_STATE.UNCERTAIN;
    const rows = await this.connection.db
      .update(nfseEvents)
      .set({
        state,
        eventXml: input.eventXml,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseEvents.id, input.eventId),
          eq(nfseEvents.state, EVENT_STATE.SUBMITTING),
          eq(nfseEvents.leaseOwner, input.owner),
          eq(nfseEvents.attemptNumber, input.attemptNumber),
        ),
      )
      .returning();

    return rows[0] ? toEvent(rows[0]) : null;
  }

  async recoverExpired(id: string): Promise<void> {
    await this.connection.db
      .update(nfseEvents)
      .set({
        state: EVENT_STATE.UNCERTAIN,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseEvents.id, id),
          eq(nfseEvents.state, EVENT_STATE.SUBMITTING),
          lt(nfseEvents.leaseExpiresAt, sql`clock_timestamp()`),
        ),
      );
  }

  async claimReconciliation(
    id: string,
    policy: ReconciliationPolicy,
  ): Promise<ReconciliationClaim> {
    return this.connection.db.transaction(async (tx) => {
      const attention = await tx
        .update(nfseEvents)
        .set({
          state: EVENT_STATE.NEEDS_ATTENTION,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, id),
            eq(nfseEvents.state, EVENT_STATE.UNCERTAIN),
            readyForAttention(nfseEvents, policy),
          ),
        )
        .returning({ id: nfseEvents.id });
      if (attention[0]) return RECONCILIATION_CLAIM.ATTENTION;

      const claimed = await tx
        .update(nfseEvents)
        .set({
          nextReconciliationAt: nextReconciliationAt(policy),
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, id),
            inArray(nfseEvents.state, [
              EVENT_STATE.UNCERTAIN,
              EVENT_STATE.NEEDS_ATTENTION,
            ]),
            reconciliationDue(nfseEvents),
          ),
        )
        .returning({ id: nfseEvents.id });

      return claimed[0]
        ? RECONCILIATION_CLAIM.CLAIMED
        : RECONCILIATION_CLAIM.NOT_DUE;
    });
  }

  async recordAnsweredLookup(id: string): Promise<void> {
    await this.connection.db
      .update(nfseEvents)
      .set({
        reconciliationCount: answeredLookup(nfseEvents),
        updatedAt: sql`clock_timestamp()`,
      })
      .where(eq(nfseEvents.id, id));
  }

  async acceptReconciled(id: string, eventXml: string): Promise<void> {
    await this.connection.db
      .update(nfseEvents)
      .set({
        state: EVENT_STATE.ACCEPTED,
        eventXml,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseEvents.id, id),
          inArray(nfseEvents.state, [
            EVENT_STATE.UNCERTAIN,
            EVENT_STATE.NEEDS_ATTENTION,
          ]),
        ),
      );
  }

  async discardUnsent(input: EventDiscard): Promise<FiscalEvent> {
    return this.connection.db.transaction(async (tx) => {
      const [row] = await tx
        .update(nfseEvents)
        .set({
          state: EVENT_STATE.DISCARDED,
          discardReason: input.reason,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(nfseEvents.id, input.eventId),
            eq(nfseEvents.state, input.state),
            inArray(nfseEvents.state, UNSENT_STATES),
            eq(nfseEvents.attemptNumber, INITIAL_ATTEMPT_NUMBER),
          ),
        )
        .returning();
      if (!row) throw new EventError(EVENT_ERROR.INVALID_TRANSITION);

      await tx.insert(nfseResolutions).values({
        operationId: input.operationId,
        eventId: input.eventId,
        apiKeyId: input.apiKeyId,
        outcome: EVENT_STATE.DISCARDED,
        evidence: input.evidence,
      });

      return toEvent(row);
    });
  }

  async acceptCertificate(
    input: EventCertificateAcceptance,
  ): Promise<FiscalEvent> {
    const [row] = await this.connection.db
      .update(nfseEvents)
      .set({
        transmitCertificateDigest: input.certificateDigest,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(nfseEvents.id, input.eventId),
          eq(nfseEvents.state, EVENT_STATE.SIGNED),
          ne(nfseEvents.transmitCertificateDigest, input.certificateDigest),
        ),
      )
      .returning();
    if (!row) throw new EventError(EVENT_ERROR.INVALID_TRANSITION);

    return toEvent(row);
  }

  async dueForReconciliation(
    contributorIds: readonly string[],
    limit: number,
  ): Promise<string[]> {
    if (contributorIds.length === 0) return [];

    const rows = await this.connection.db
      .select({ id: nfseEvents.id })
      .from(nfseEvents)
      .where(
        and(
          inArray(nfseEvents.contributorId, [...contributorIds]),
          inArray(nfseEvents.state, [
            EVENT_STATE.UNCERTAIN,
            EVENT_STATE.NEEDS_ATTENTION,
          ]),
          reconciliationDue(nfseEvents),
        ),
      )
      .orderBy(nfseEvents.updatedAt)
      .limit(limit);
    return rows.map((row) => row.id);
  }

  // First lock of every transaction that creates or sends a document.
  private async assertNotRestoring(
    tx: Pick<Database, 'execute'>,
  ): Promise<void> {
    if (!(await this.gate.allows(tx))) {
      throw new EventError(EVENT_ERROR.NOT_READY, RESTORE_IN_PROGRESS_DETAILS);
    }
  }
}
