import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import type { ServiceTemplateFields } from './service-template.types';
import {
  applyServiceTemplate,
  templateProblems,
  withIssuerDefaults,
} from './service-template-rules';

const ME_EPP: IssuerProfile = {
  document: { type: 'cnpj', value: '12345678000195' },
  municipalityCode: '4205407',
  municipalRegistration: null,
  simpleNationalOption: '3',
  specialRegime: '0',
  simpleNationalTaxRegime: '1',
};

const NOT_OPTANT: IssuerProfile = {
  ...ME_EPP,
  simpleNationalOption: '1',
  simpleNationalTaxRegime: null,
};

const template: ServiceTemplateFields = {
  name: 'Consulting',
  nationalTaxCode: '010101',
  nbs: '123456789',
  description: 'Software consulting',
  providedAtMunicipalityCode: '4205407',
  issTaxation: '1',
  issWithheld: '1',
  totalTaxPercentage: '6.00',
  totalTaxIndicator: null,
  active: true,
};

describe('templateProblems', () => {
  it('accepts a template that produces a valid DPS for the issuer', () => {
    expect(templateProblems(template, ME_EPP)).toEqual([]);
  });

  it('refuses a tax total that does not fit the Simples Nacional option', () => {
    const problems = templateProblems(template, NOT_OPTANT);

    expect(problems).toEqual([
      expect.objectContaining({ path: 'totalTaxPercentage' }),
    ]);
  });

  it('requires exactly one tax total', () => {
    const problems = templateProblems(
      { ...template, totalTaxPercentage: null },
      ME_EPP,
    );

    expect(problems.map((problem) => problem.path)).toContain('values');
  });
});

describe('withIssuerDefaults', () => {
  it('uses the issuer municipality when none is given', () => {
    const fields = withIssuerDefaults(
      { ...template, providedAtMunicipalityCode: null },
      ME_EPP,
    );

    expect(fields.providedAtMunicipalityCode).toBe('4205407');
  });
});

describe('applyServiceTemplate', () => {
  it('fills service and values from the template', () => {
    const applied = applyServiceTemplate(
      {
        serviceTemplateId: 'template',
        competenceDate: '2026-12-01',
        values: { serviceAmount: '150.00' },
      },
      template,
    );

    expect(applied).toEqual({
      competenceDate: '2026-12-01',
      service: {
        providedAtMunicipalityCode: '4205407',
        nationalTaxCode: '010101',
        description: 'Software consulting',
        nbs: '123456789',
      },
      values: {
        serviceAmount: '150.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxPercentage: '6.00',
      },
    });
  });

  it('lets the request override any field', () => {
    const applied = applyServiceTemplate(
      {
        serviceTemplateId: 'template',
        service: { description: 'December consulting', nbs: undefined },
        values: { serviceAmount: '10.00', issWithheld: '2' },
      },
      template,
    );

    expect(applied.service).toMatchObject({
      description: 'December consulting',
      nbs: '123456789',
    });
    expect(applied.values).toMatchObject({ issWithheld: '2' });
  });

  it('replaces the whole tax total pair when the request sets one side', () => {
    const applied = applyServiceTemplate(
      {
        serviceTemplateId: 'template',
        values: { serviceAmount: '10.00', totalTaxIndicator: '0' },
      },
      template,
    );

    expect(applied.values).toEqual({
      serviceAmount: '10.00',
      issTaxation: '1',
      issWithheld: '1',
      totalTaxIndicator: '0',
    });
  });
});
