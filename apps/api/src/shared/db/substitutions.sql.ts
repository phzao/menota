import type { SQL } from 'drizzle-orm';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { Database } from './database.module';
import { nfseOperations, nfseResolutions } from './schema';

type Executor = Pick<Database, 'select'>;

const REJECTED = 'rejected';
const REJECTION_CONFIRMED = 'rejection_confirmed';

export interface StoredSubstitution {
  id: string;
  state: string;
  apiKeyId: string;
  idempotencyKey: string;
  unconfirmedRejection: boolean;
}

function hasResolution(executor: Executor, outcome: string): SQL {
  const resolution = executor
    .select({ id: nfseResolutions.id })
    .from(nfseResolutions)
    .where(
      and(
        eq(nfseResolutions.operationId, nfseOperations.id),
        isNull(nfseResolutions.eventId),
        eq(nfseResolutions.outcome, outcome),
      ),
    );
  return sql`EXISTS (${resolution})`;
}

export function substitutionsOf(
  executor: Executor,
  originalOperationId: string,
): Promise<StoredSubstitution[]> {
  return executor
    .select({
      id: nfseOperations.id,
      state: nfseOperations.state,
      apiKeyId: nfseOperations.apiKeyId,
      idempotencyKey: nfseOperations.clientIdempotencyKey,
      unconfirmedRejection: sql<boolean>`(${hasResolution(executor, REJECTED)} AND NOT ${hasResolution(executor, REJECTION_CONFIRMED)})`,
    })
    .from(nfseOperations)
    .where(eq(nfseOperations.replacesOperationId, originalOperationId))
    .orderBy(asc(nfseOperations.createdAt), asc(nfseOperations.id));
}
