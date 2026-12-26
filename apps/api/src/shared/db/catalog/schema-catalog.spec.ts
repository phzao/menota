import type { ColumnDefinition, SchemaCatalog } from './schema-catalog';
import {
  CATALOG_ITEM,
  compareCatalogs,
  describeDifference,
} from './schema-catalog';

const TABLE = 'nfse_contributors';

function column(overrides: Partial<ColumnDefinition> = {}): ColumnDefinition {
  return {
    table: TABLE,
    name: 'document_type',
    type: 'character varying(4)',
    notNull: true,
    defaultExpression: "'cnpj'::character varying",
    ...overrides,
  };
}

function catalog(overrides: Partial<SchemaCatalog> = {}): SchemaCatalog {
  return {
    columns: [column(), column({ name: 'id', type: 'uuid' })],
    constraints: [
      {
        table: TABLE,
        name: 'nfse_contributors_document_unique',
        definition: 'UNIQUE (document)',
      },
    ],
    indexes: [],
    ...overrides,
  };
}

describe('compareCatalogs', () => {
  it('accepts identical catalogs regardless of order', () => {
    const expected = catalog();
    const actual = catalog({ columns: [...expected.columns].reverse() });

    expect(compareCatalogs(expected, actual)).toEqual([]);
  });

  it('reports a column default that differs', () => {
    const actual = catalog({
      columns: [
        column({ defaultExpression: null }),
        column({ name: 'id', type: 'uuid' }),
      ],
    });

    const [difference] = compareCatalogs(catalog(), actual);

    expect(difference).toMatchObject({
      item: CATALOG_ITEM.COLUMN,
      name: 'document_type',
    });
    expect(describeDifference(difference)).toContain('no default');
  });

  it('reports a missing table once instead of each column', () => {
    const differences = compareCatalogs(
      catalog(),
      catalog({ columns: [], constraints: [] }),
    );

    expect(differences).toEqual([
      expect.objectContaining({ item: CATALOG_ITEM.TABLE, actual: null }),
    ]);
  });

  it('reports constraints and indexes the migrations do not create', () => {
    const actual = catalog({
      indexes: [
        {
          table: TABLE,
          name: 'extra_idx',
          definition: 'CREATE INDEX extra_idx ON public.nfse_contributors',
        },
      ],
    });

    expect(compareCatalogs(catalog(), actual)).toEqual([
      expect.objectContaining({ item: CATALOG_ITEM.INDEX, expected: null }),
    ]);
  });

  it('ignores tables that do not belong to me-nota', () => {
    const actual = catalog({
      columns: [...catalog().columns, column({ table: 'other_table' })],
    });

    expect(compareCatalogs(catalog(), actual)).toEqual([]);
  });
});
