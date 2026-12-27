import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';

import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE } from './migration-state';
import * as schema from './schema';

export const APPLICATION_SCHEMA = 'public';

const SCHEMA_EXPORTS: readonly unknown[] = Object.values(schema);

export const ME_NOTA_TABLES: readonly string[] = SCHEMA_EXPORTS.filter(
  (value): value is PgTable => is(value, PgTable),
)
  .map((table) => getTableName(table))
  .sort();

export const OWNED_RELATIONS: ReadonlySet<string> = new Set([
  ...ME_NOTA_TABLES.map((name) => `${APPLICATION_SCHEMA}.${name}`),
  `${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
]);

export function foreignRelations(qualifiedNames: readonly string[]): string[] {
  return qualifiedNames.filter((name) => !OWNED_RELATIONS.has(name)).sort();
}
