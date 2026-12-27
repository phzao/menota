import type { SQL } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { ReconciliationPolicy } from '../operations/operation-policy';

export interface ReconciliationColumns {
  reconciliationCount: AnyPgColumn;
  createdAt: AnyPgColumn;
  nextReconciliationAt: AnyPgColumn;
}

export function reconciliationDue(columns: ReconciliationColumns): SQL {
  return sql`(${columns.nextReconciliationAt} IS NULL OR ${columns.nextReconciliationAt} <= clock_timestamp())`;
}

export function nextReconciliationAt(policy: ReconciliationPolicy): SQL {
  return sql`clock_timestamp() + (${policy.intervalMinutes} * interval '1 minute')`;
}

export function readyForAttention(
  columns: ReconciliationColumns,
  policy: ReconciliationPolicy,
): SQL {
  const answered = sql`${columns.reconciliationCount} >= ${policy.minAnsweredLookups}`;
  const exhausted = sql`${columns.reconciliationCount} >= ${policy.maxAttempts}`;
  const expired = sql`${columns.createdAt} <= clock_timestamp() - (${policy.maxAgeHours} * interval '1 hour')`;

  return sql`(${answered} AND (${exhausted} OR ${expired}))`;
}

export function answeredLookup(columns: ReconciliationColumns): SQL {
  return sql`${columns.reconciliationCount} + 1`;
}
