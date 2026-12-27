import type { ValidationDetail } from '@shared/errors/validation-details';
import { validationDetails } from '@shared/errors/validation-details';

import type { DpsInput } from '@modules/dps/domain/dps.types';
import { dpsInputSchema } from '@modules/dps/domain/dps.types';
import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';
import { profileContributor } from '@modules/issuer/domain/issuer-rules';

import type {
  ServiceTemplate,
  ServiceTemplateFields,
  ServiceTemplateInput,
  ServiceTemplateView,
} from './service-template.types';

type DpsService = DpsInput['service'];
type DpsValues = DpsInput['values'];

const PROBE_ENVIRONMENT = 'restricted';
const PROBE_SERIES = '1';
const PROBE_NUMBER = '1';
const PROBE_ISSUED_AT = '2026-01-01T12:00:00-03:00';
const PROBE_COMPETENCE = '2026-01-01';
const PROBE_AMOUNT = '1.00';
const DPS_SECTIONS = new Set(['service', 'values', 'contributor']);

export interface TemplateRequestParts {
  serviceTemplateId?: string;
  service?: Partial<DpsService>;
  values?: Partial<DpsValues>;
}

export function templateService(template: ServiceTemplateFields): DpsService {
  return {
    providedAtMunicipalityCode: template.providedAtMunicipalityCode,
    nationalTaxCode: template.nationalTaxCode,
    description: template.description,
    ...(template.nbs ? { nbs: template.nbs } : {}),
  };
}

export function templateValues(
  template: ServiceTemplateFields,
): Omit<DpsValues, 'serviceAmount'> {
  return {
    issTaxation: template.issTaxation,
    issWithheld: template.issWithheld,
    ...(template.totalTaxPercentage !== null
      ? { totalTaxPercentage: template.totalTaxPercentage }
      : {}),
    ...(template.totalTaxIndicator !== null
      ? { totalTaxIndicator: template.totalTaxIndicator }
      : {}),
  };
}

function definedEntries<T extends object>(value: T | undefined): Partial<T> {
  if (!value) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

function overridesTaxTotal(values: Partial<DpsValues>): boolean {
  return (
    values.totalTaxPercentage !== undefined ||
    values.totalTaxIndicator !== undefined
  );
}

export function applyServiceTemplate<T extends TemplateRequestParts>(
  request: T,
  template: ServiceTemplateFields,
): Omit<T, 'serviceTemplateId'> {
  const { serviceTemplateId: _templateId, ...rest } = request;
  const requestValues = definedEntries(request.values);
  const {
    totalTaxPercentage: _percentage,
    totalTaxIndicator: _indicator,
    ...valuesWithoutTaxTotal
  } = templateValues(template);
  const baseValues = overridesTaxTotal(requestValues)
    ? valuesWithoutTaxTotal
    : templateValues(template);

  return {
    ...rest,
    service: {
      ...templateService(template),
      ...definedEntries(request.service),
    },
    values: { ...baseValues, ...requestValues },
  };
}

function templateDetail(detail: ValidationDetail): ValidationDetail {
  const [section, ...field] = detail.path.split('.');
  const path =
    section && DPS_SECTIONS.has(section) && field.length > 0
      ? field.join('.')
      : detail.path;
  return { ...detail, path };
}

export function templateProblems(
  template: ServiceTemplateFields,
  issuer: IssuerProfile,
): ValidationDetail[] {
  const parsed = dpsInputSchema.safeParse({
    environment: PROBE_ENVIRONMENT,
    municipalityCode: issuer.municipalityCode,
    contributor: profileContributor(issuer),
    series: PROBE_SERIES,
    number: PROBE_NUMBER,
    issuedAt: PROBE_ISSUED_AT,
    competenceDate: PROBE_COMPETENCE,
    service: templateService(template),
    values: { serviceAmount: PROBE_AMOUNT, ...templateValues(template) },
  });
  return parsed.success
    ? []
    : validationDetails(parsed.error).map(templateDetail);
}

export function withIssuerDefaults(
  input: ServiceTemplateInput,
  issuer: IssuerProfile,
): ServiceTemplateFields {
  return {
    ...input,
    providedAtMunicipalityCode:
      input.providedAtMunicipalityCode ?? issuer.municipalityCode,
  };
}

export function toServiceTemplateView(
  template: ServiceTemplate,
): ServiceTemplateView {
  const { contributorId: _contributorId, ...fields } = template;
  return {
    ...fields,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}
