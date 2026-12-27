export interface ColumnDefinition {
  table: string;
  name: string;
  type: string;
  notNull: boolean;
  defaultExpression: string | null;
}

export interface ConstraintDefinition {
  table: string;
  name: string;
  definition: string;
}

export interface IndexDefinition {
  table: string;
  name: string;
  definition: string;
}

export interface SchemaCatalog {
  columns: readonly ColumnDefinition[];
  constraints: readonly ConstraintDefinition[];
  indexes: readonly IndexDefinition[];
}

export const CATALOG_ITEM = {
  TABLE: 'table',
  COLUMN: 'column',
  CONSTRAINT: 'constraint',
  INDEX: 'index',
} as const;

export type CatalogItem = (typeof CATALOG_ITEM)[keyof typeof CATALOG_ITEM];

export interface CatalogDifference {
  item: CatalogItem;
  table: string;
  name: string;
  expected: string | null;
  actual: string | null;
}

interface CatalogEntry {
  table: string;
  name: string;
  signature: string;
}

const NO_DEFAULT = 'no default';

export function columnSignature(column: ColumnDefinition): string {
  const nullability = column.notNull ? 'NOT NULL' : 'NULL';
  const defaultValue = column.defaultExpression ?? NO_DEFAULT;
  return `${column.type} ${nullability} DEFAULT ${defaultValue}`;
}

export function catalogTables(catalog: SchemaCatalog): ReadonlySet<string> {
  return new Set(catalog.columns.map((column) => column.table));
}

function entryKey(entry: Pick<CatalogEntry, 'table' | 'name'>): string {
  return `${entry.table}.${entry.name}`;
}

function compareEntries(
  item: CatalogItem,
  expected: readonly CatalogEntry[],
  actual: readonly CatalogEntry[],
  tables: ReadonlySet<string>,
): CatalogDifference[] {
  const actualByKey = new Map(
    actual
      .filter((entry) => tables.has(entry.table))
      .map((entry) => [entryKey(entry), entry]),
  );
  const differences: CatalogDifference[] = [];

  for (const entry of expected) {
    if (!tables.has(entry.table)) continue;
    const key = entryKey(entry);
    const found = actualByKey.get(key);
    actualByKey.delete(key);
    if (found?.signature === entry.signature) continue;
    differences.push({
      item,
      table: entry.table,
      name: entry.name,
      expected: entry.signature,
      actual: found?.signature ?? null,
    });
  }

  for (const extra of actualByKey.values()) {
    differences.push({
      item,
      table: extra.table,
      name: extra.name,
      expected: null,
      actual: extra.signature,
    });
  }

  return differences;
}

function byLocation(left: CatalogDifference, right: CatalogDifference): number {
  return (
    left.table.localeCompare(right.table) ||
    left.item.localeCompare(right.item) ||
    left.name.localeCompare(right.name)
  );
}

export function compareCatalogs(
  expected: SchemaCatalog,
  actual: SchemaCatalog,
): CatalogDifference[] {
  const expectedTables = catalogTables(expected);
  const actualTables = catalogTables(actual);
  const missingTables = [...expectedTables].filter(
    (table) => !actualTables.has(table),
  );
  const comparedTables = new Set(
    [...expectedTables].filter((table) => actualTables.has(table)),
  );

  const columns = (catalog: SchemaCatalog): CatalogEntry[] =>
    catalog.columns.map((column) => ({
      table: column.table,
      name: column.name,
      signature: columnSignature(column),
    }));
  const definitions = (
    entries: readonly (ConstraintDefinition | IndexDefinition)[],
  ): CatalogEntry[] =>
    entries.map((entry) => ({
      table: entry.table,
      name: entry.name,
      signature: entry.definition,
    }));

  return [
    ...missingTables.map((table): CatalogDifference => ({
      item: CATALOG_ITEM.TABLE,
      table,
      name: table,
      expected: table,
      actual: null,
    })),
    ...compareEntries(
      CATALOG_ITEM.COLUMN,
      columns(expected),
      columns(actual),
      comparedTables,
    ),
    ...compareEntries(
      CATALOG_ITEM.CONSTRAINT,
      definitions(expected.constraints),
      definitions(actual.constraints),
      comparedTables,
    ),
    ...compareEntries(
      CATALOG_ITEM.INDEX,
      definitions(expected.indexes),
      definitions(actual.indexes),
      comparedTables,
    ),
  ].sort(byLocation);
}

export function describeDifference(difference: CatalogDifference): string {
  const location =
    difference.item === CATALOG_ITEM.TABLE
      ? `table ${difference.table}`
      : `${difference.item} ${difference.table}.${difference.name}`;
  if (difference.actual === null) return `${location}: missing`;
  if (difference.expected === null) {
    return `${location}: not created by the migrations (${difference.actual})`;
  }
  return `${location}: expected ${difference.expected}, found ${difference.actual}`;
}
