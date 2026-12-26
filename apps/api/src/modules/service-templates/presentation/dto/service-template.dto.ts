import { z } from 'zod';

import { SERVICE_TEMPLATE_NAME_LENGTH } from '@shared/fiscal/service-template-limits';

import {
  DPS_LIMIT,
  DPS_PATTERN,
  ISS_TAXATION_CODES,
  ISS_WITHHOLDING_CODES,
  NO_TAX_TOTAL_INDICATOR,
} from '@modules/dps/domain/dps.constants';

export const serviceTemplateSchema = z.strictObject({
  name: z.string().trim().min(1).max(SERVICE_TEMPLATE_NAME_LENGTH),
  nationalTaxCode: z.string().regex(DPS_PATTERN.NATIONAL_TAX_CODE),
  nbs: z.string().regex(DPS_PATTERN.NBS).nullish(),
  description: z.string().trim().min(1).max(DPS_LIMIT.DESCRIPTION_MAX),
  providedAtMunicipalityCode: z.string().regex(DPS_PATTERN.IBGE_CODE).nullish(),
  issTaxation: z.enum(ISS_TAXATION_CODES),
  issWithheld: z.enum(ISS_WITHHOLDING_CODES),
  totalTaxPercentage: z.string().regex(DPS_PATTERN.TAX_PERCENTAGE).nullish(),
  totalTaxIndicator: z.literal(NO_TAX_TOTAL_INDICATOR).nullish(),
  active: z.boolean().default(true),
});

export type ServiceTemplateRequest = z.infer<typeof serviceTemplateSchema>;

export const serviceTemplateIdSchema = z.uuid();

export const serviceTemplateListSchema = z.strictObject({
  includeInactive: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type ServiceTemplateListRequest = z.infer<
  typeof serviceTemplateListSchema
>;
