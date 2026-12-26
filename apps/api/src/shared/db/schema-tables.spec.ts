import { foreignRelations, ME_NOTA_TABLES } from './schema-tables';

describe('me-nota relations', () => {
  it('knows every application table', () => {
    expect(ME_NOTA_TABLES).toEqual(
      expect.arrayContaining([
        'nfse_operations',
        'nfse_events',
        'nfse_settings',
        'nfse_restores',
      ]),
    );
  });

  it('flags anything that is not ours, in public or in the migrations schema', () => {
    expect(
      foreignRelations([
        'public.nfse_operations',
        'drizzle.__drizzle_migrations',
        'public.customers',
        'public.report_view',
        'drizzle.other_app_migrations',
      ]),
    ).toEqual([
      'drizzle.other_app_migrations',
      'public.customers',
      'public.report_view',
    ]);
  });
});
