import { DomainError } from '@shared/errors/domain-error';
import type { ValidationDetail } from '@shared/errors/validation-details';

import type { DpsInput } from '@modules/dps/domain/dps.types';

type DpsValues = DpsInput['values'];

export interface ServiceTemplateFields {
  name: string;
  nationalTaxCode: string;
  nbs: string | null;
  description: string;
  providedAtMunicipalityCode: string;
  issTaxation: DpsValues['issTaxation'];
  issWithheld: DpsValues['issWithheld'];
  totalTaxPercentage: string | null;
  totalTaxIndicator: NonNullable<DpsValues['totalTaxIndicator']> | null;
  active: boolean;
}

export interface ServiceTemplate extends ServiceTemplateFields {
  id: string;
  contributorId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ServiceTemplateView extends ServiceTemplateFields {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export type ServiceTemplateInput = Omit<
  ServiceTemplateFields,
  'providedAtMunicipalityCode' | 'active'
> & {
  providedAtMunicipalityCode: string | null;
  active: boolean;
};

export const SERVICE_TEMPLATE_ERROR = {
  NOT_FOUND: 'service_template_not_found',
  NAME_TAKEN: 'service_template_name_taken',
  INVALID: 'invalid_service_template',
  ISSUER_NOT_CONFIGURED: 'issuer_not_configured',
  MANAGED_BY_ENVIRONMENT: 'settings_managed_by_environment',
} as const;

export type ServiceTemplateErrorCode =
  (typeof SERVICE_TEMPLATE_ERROR)[keyof typeof SERVICE_TEMPLATE_ERROR];

export class ServiceTemplateError extends DomainError<ServiceTemplateErrorCode> {
  constructor(
    code: ServiceTemplateErrorCode,
    details?: readonly ValidationDetail[],
  ) {
    super(code, details);
  }
}
