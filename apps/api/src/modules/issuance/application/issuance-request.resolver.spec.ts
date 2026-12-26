import type { KeyIdentity } from '@modules/access/domain/access.types';
import type { ServiceTemplateRepository } from '@modules/service-templates/domain/ports/service-template.repository';
import type { ServiceTemplate } from '@modules/service-templates/domain/service-template.types';

import type { IssuanceRequest } from '../domain/issuance.types';

import { IssuanceRequestResolver } from './issuance-request.resolver';

const CONTRIBUTOR = '00000000-0000-4000-8000-000000000001';
const OTHER_CONTRIBUTOR = '00000000-0000-4000-8000-000000000002';
const TEMPLATE_ID = '00000000-0000-4000-8000-0000000000aa';

const identity: KeyIdentity = {
  id: '00000000-0000-4000-8000-0000000000ff',
  contributorIds: [CONTRIBUTOR],
  permissions: ['issue'],
};

const stored: ServiceTemplate = {
  id: TEMPLATE_ID,
  contributorId: CONTRIBUTOR,
  name: 'Consulting',
  nationalTaxCode: '010101',
  nbs: null,
  description: 'Software consulting',
  providedAtMunicipalityCode: '4205407',
  issTaxation: '1',
  issWithheld: '1',
  totalTaxPercentage: '6.00',
  totalTaxIndicator: null,
  active: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

class FakeTemplates implements ServiceTemplateRepository {
  constructor(private readonly template: ServiceTemplate | null) {}

  async list(): Promise<ServiceTemplate[]> {
    return this.template ? [this.template] : [];
  }

  async find(id: string): Promise<ServiceTemplate | null> {
    return this.template?.id === id ? this.template : null;
  }

  async create(): Promise<ServiceTemplate> {
    throw new Error('Not used');
  }

  async update(): Promise<ServiceTemplate | null> {
    throw new Error('Not used');
  }

  async deactivate(): Promise<ServiceTemplate | null> {
    throw new Error('Not used');
  }
}

const request: IssuanceRequest = {
  contributorId: CONTRIBUTOR,
  environment: 'restricted',
  series: '1',
  issuedAt: '2026-12-20T10:00:00-03:00',
  competenceDate: '2026-12-01',
  applicationVersion: 'nfse-api-0.1',
  serviceTemplateId: TEMPLATE_ID,
  values: { serviceAmount: '150.00' },
};

describe('IssuanceRequestResolver', () => {
  it('builds a complete input from the template', async () => {
    const resolver = new IssuanceRequestResolver(new FakeTemplates(stored));

    const input = await resolver.resolve(request, identity);

    expect(input.service).toEqual({
      providedAtMunicipalityCode: '4205407',
      nationalTaxCode: '010101',
      description: 'Software consulting',
    });
    expect(input.values).toMatchObject({
      serviceAmount: '150.00',
      totalTaxPercentage: '6.00',
    });
    expect(input).not.toHaveProperty('serviceTemplateId');
  });

  it.each([
    ['missing', null],
    ['inactive', { ...stored, active: false }],
    ['of another contributor', { ...stored, contributorId: OTHER_CONTRIBUTOR }],
  ])('refuses a %s template', async (_case, template) => {
    const resolver = new IssuanceRequestResolver(new FakeTemplates(template));

    await expect(resolver.resolve(request, identity)).rejects.toMatchObject({
      code: 'service_template_unavailable',
    });
  });

  it('accepts the template version seen at review', async () => {
    const resolver = new IssuanceRequestResolver(new FakeTemplates(stored));

    const input = await resolver.resolve(
      { ...request, serviceTemplateUpdatedAt: stored.updatedAt.toISOString() },
      identity,
    );

    expect(input).not.toHaveProperty('serviceTemplateUpdatedAt');
  });

  it('refuses a template changed after review', async () => {
    const resolver = new IssuanceRequestResolver(new FakeTemplates(stored));
    const seenAtReview = new Date(
      stored.updatedAt.getTime() - 1000,
    ).toISOString();

    await expect(
      resolver.resolve(
        { ...request, serviceTemplateUpdatedAt: seenAtReview },
        identity,
      ),
    ).rejects.toMatchObject({ code: 'service_template_changed' });
  });

  it('requires service and values without a template', async () => {
    const resolver = new IssuanceRequestResolver(new FakeTemplates(null));
    const { serviceTemplateId: _id, ...withoutTemplate } = request;

    await expect(
      resolver.resolve(withoutTemplate, identity),
    ).rejects.toMatchObject({
      code: 'invalid_input',
      details: expect.arrayContaining([
        expect.objectContaining({ path: 'service' }),
      ]),
    });
  });
});
