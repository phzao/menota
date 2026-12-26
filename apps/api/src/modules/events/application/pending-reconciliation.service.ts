import { Inject, Injectable, Logger } from '@nestjs/common';

import { KeyIdentity } from '@modules/access/domain/access.types';
import {
  ISSUANCE_ERROR,
  IssuanceError,
  OperationView,
} from '@modules/issuance/domain/issuance.types';
import {
  PENDING_OPERATIONS,
  PendingOperations,
} from '@modules/issuance/domain/ports/pending-operations';

import { EventError } from '../domain/event-error';
import { EventView } from '../domain/events.types';
import {
  EVENT_REPOSITORY,
  EventRepository,
} from '../domain/ports/event.repository';

import { EventService } from './event.service';

export const PENDING_RECONCILIATION_BATCH = 10;

export interface PendingReconciliationResult {
  operations: OperationView[];
  events: EventView[];
  // Safe codes of the items left out, with how many failed for each one.
  skipped: Record<string, number>;
  // Shared cause that stopped the batch before its end.
  interruptedBy: string | null;
}

interface Consultation<T> {
  view: T;
  unavailable: string | null;
}

// The item changed or disappeared after it was selected.
const ITEM_FAILURES: ReadonlySet<string> = new Set([
  ISSUANCE_ERROR.NOT_FOUND,
  ISSUANCE_ERROR.INVALID_TRANSITION,
  ISSUANCE_ERROR.OPERATION_CONFLICT,
]);

function sharedCause(error: unknown): string | null {
  const notReady =
    (error instanceof IssuanceError || error instanceof EventError) &&
    error.code === ISSUANCE_ERROR.NOT_READY;
  return notReady ? (error.details?.[0]?.code ?? error.code) : null;
}

function itemFailure(error: unknown): string | null {
  const known = error instanceof IssuanceError || error instanceof EventError;
  return known && ITEM_FAILURES.has(error.code) ? error.code : null;
}

@Injectable()
export class PendingReconciliationService {
  private readonly logger = new Logger(PendingReconciliationService.name);

  constructor(
    @Inject(PENDING_OPERATIONS)
    private readonly operations: PendingOperations,
    @Inject(EVENT_REPOSITORY) private readonly events: EventRepository,
    private readonly eventService: EventService,
  ) {}

  async reconcilePending(
    identity: KeyIdentity,
  ): Promise<PendingReconciliationResult> {
    const result: PendingReconciliationResult = {
      operations: [],
      events: [],
      skipped: {},
      interruptedBy: null,
    };

    const operationIds = await this.operations.due(
      identity,
      PENDING_RECONCILIATION_BATCH,
    );
    result.operations = await this.consultEach(operationIds, result, (id) =>
      this.operations.consult(id, identity),
    );

    if (!result.interruptedBy) {
      const eventIds = await this.events.dueForReconciliation(
        identity.contributorIds,
        PENDING_RECONCILIATION_BATCH,
      );
      result.events = await this.consultEach(eventIds, result, (id) =>
        this.eventService.consult(id, identity),
      );
    }

    this.report(result);
    return result;
  }

  private async consultEach<T>(
    ids: readonly string[],
    result: Pick<PendingReconciliationResult, 'skipped' | 'interruptedBy'>,
    consult: (id: string) => Promise<Consultation<T>>,
  ): Promise<T[]> {
    const views: T[] = [];
    for (const id of ids) {
      try {
        const { view, unavailable } = await consult(id);
        views.push(view);
        result.interruptedBy = unavailable;
      } catch (error) {
        const code = itemFailure(error);
        result.interruptedBy = sharedCause(error);
        if (!code && !result.interruptedBy) throw error;
        if (code) result.skipped[code] = (result.skipped[code] ?? 0) + 1;
      }
      if (result.interruptedBy) break;
    }
    return views;
  }

  private report(result: PendingReconciliationResult): void {
    const skipped = Object.entries(result.skipped)
      .map(([code, total]) => `${code}=${total}`)
      .join(' ');
    if (skipped) this.logger.warn(`Pending items skipped: ${skipped}`);
    if (result.interruptedBy) {
      this.logger.warn(`Pending batch interrupted: ${result.interruptedBy}`);
    }
  }
}
