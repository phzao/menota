import type { Pool, PoolClient } from 'pg';

import type {
  ColumnDefinition,
  ConstraintDefinition,
  IndexDefinition,
  SchemaCatalog,
} from './schema-catalog';

const APPLICATION_SCHEMA = 'public';

const COLUMNS_SQL = `
  SELECT c.relname AS "table",
         a.attname AS "name",
         format_type(a.atttypid, a.atttypmod) AS "type",
         a.attnotnull AS "notNull",
         pg_get_expr(d.adbin, d.adrelid) AS "defaultExpression"
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE n.nspname = $1
     AND c.relkind IN ('r', 'p')
     AND a.attnum > 0
     AND NOT a.attisdropped`;

const CONSTRAINTS_SQL = `
  SELECT c.relname AS "table",
         con.conname AS "name",
         pg_get_constraintdef(con.oid) AS "definition"
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = $1
     AND con.contype <> 'n'`;

const INDEXES_SQL = `
  SELECT t.relname AS "table",
         i.relname AS "name",
         pg_get_indexdef(i.oid) AS "definition"
    FROM pg_index x
    JOIN pg_class i ON i.oid = x.indexrelid
    JOIN pg_class t ON t.oid = x.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
   WHERE n.nspname = $1
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint con
        WHERE con.conindid = i.oid AND con.contype IN ('p', 'u', 'x')
     )`;

type Queryable = Pool | PoolClient;

export async function readSchemaCatalog(
  database: Queryable,
): Promise<SchemaCatalog> {
  const [columns, constraints, indexes] = await Promise.all([
    database.query<ColumnDefinition>(COLUMNS_SQL, [APPLICATION_SCHEMA]),
    database.query<ConstraintDefinition>(CONSTRAINTS_SQL, [APPLICATION_SCHEMA]),
    database.query<IndexDefinition>(INDEXES_SQL, [APPLICATION_SCHEMA]),
  ]);

  return {
    columns: columns.rows,
    constraints: constraints.rows,
    indexes: indexes.rows,
  };
}
