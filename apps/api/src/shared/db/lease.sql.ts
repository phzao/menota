import type { AnyColumn, SQL } from 'drizzle-orm';
import { and, eq, gt, sql } from 'drizzle-orm';

export interface LeaseColumns {
  leaseOwner: AnyColumn;
  leaseExpiresAt: AnyColumn;
}

export interface HeldLease {
  owner: string;
  leaseExpiresAt: string;
}

export function leaseEnd(leaseMs: number): SQL {
  return sql`clock_timestamp() + (${leaseMs} * interval '1 millisecond')`;
}

// Always later than the current deadline, even if the server clock went back.
// The old deadline then identifies a lease that was already renewed.
export function renewedLeaseEnd(columns: LeaseColumns, leaseMs: number): SQL {
  return sql`GREATEST(${leaseEnd(leaseMs)}, ${columns.leaseExpiresAt} + interval '1 microsecond')`;
}

// Text keeps the microseconds that a JavaScript Date would drop.
export function leaseDeadline(columns: LeaseColumns): SQL<string> {
  return sql<string>`${columns.leaseExpiresAt}::text`;
}

export function holdsLease(
  columns: LeaseColumns,
  lease: HeldLease,
): SQL | undefined {
  return and(
    eq(columns.leaseOwner, lease.owner),
    sql`${columns.leaseExpiresAt} = ${lease.leaseExpiresAt}::timestamptz`,
    gt(columns.leaseExpiresAt, sql`clock_timestamp()`),
  );
}
