import { z } from 'zod';

import { DomainError } from '@shared/errors/domain-error';
import type { FederalDocumentType } from '@shared/fiscal/federal-document';
import {
  FEDERAL_DOCUMENT_TYPE,
  isFederalDocument,
} from '@shared/fiscal/federal-document';
import { NFSE_ACCESS_KEY_PATTERN } from '@shared/fiscal/fiscal-codes';
import { isCivilDate, startsWithCivilDate } from '@shared/time/civil-date';

import {
  DEFAULT_APPLICATION_VERSION,
  DPS_LIMIT,
  DPS_PATTERN,
  ISS_TAXATION_CODES,
  ISS_WITHHOLDING_CODES,
  NO_TAX_TOTAL_INDICATOR,
  SIMPLE_NATIONAL_OPTION,
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIME_CODES,
  SPECIAL_REGIME_CODES,
  SUBSTITUTION_REASON_CODES,
} from './dps.constants';

const NFSE_ENVIRONMENTS = ['restricted', 'production'] as const;
const ONE_TAKER_DOCUMENT = 1;

const money = z.string().regex(DPS_PATTERN.MONEY);
const day = z
  .string()
  .regex(DPS_PATTERN.DATE)
  .refine(isCivilDate, 'The date does not exist');
const issuedAt = z
  .string()
  .regex(DPS_PATTERN.ISSUED_AT)
  .refine(startsWithCivilDate, 'The date does not exist');
const ibgeCode = z.string().regex(DPS_PATTERN.IBGE_CODE);

function takerDocument(type: FederalDocumentType) {
  return z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => isFederalDocument(value, type), 'Invalid document');
}

const contributorSchema = z
  .object({
    cnpj: z.string().regex(DPS_PATTERN.ISSUER_CNPJ).optional(),
    cpf: z.string().regex(DPS_PATTERN.CPF).optional(),
    municipalRegistration: z
      .string()
      .max(DPS_LIMIT.MUNICIPAL_REGISTRATION_MAX)
      .optional(),
    simpleNationalOption: z.enum(SIMPLE_NATIONAL_OPTIONS),
    specialRegime: z.enum(SPECIAL_REGIME_CODES),
    simpleNationalTaxRegime: z
      .enum(SIMPLE_NATIONAL_TAX_REGIME_CODES)
      .optional(),
  })
  .refine(
    (value) =>
      Number(Boolean(value.cnpj)) + Number(Boolean(value.cpf)) ===
      ONE_TAKER_DOCUMENT,
    'Exactly one contributor document is required',
  );

const substitutionSchema = z
  .object({
    accessKey: z.string().regex(NFSE_ACCESS_KEY_PATTERN),
    reasonCode: z.enum(SUBSTITUTION_REASON_CODES),
    reason: z
      .string()
      .min(DPS_LIMIT.SUBSTITUTION_REASON_MIN)
      .max(DPS_LIMIT.SUBSTITUTION_REASON_MAX)
      .optional(),
  })
  .strict();

const takerSchema = z
  .object({
    cnpj: takerDocument(FEDERAL_DOCUMENT_TYPE.CNPJ).optional(),
    cpf: takerDocument(FEDERAL_DOCUMENT_TYPE.CPF).optional(),
    name: z.string().min(1).max(DPS_LIMIT.TAKER_NAME_MAX),
  })
  .refine(
    (value) =>
      Number(Boolean(value.cnpj)) + Number(Boolean(value.cpf)) ===
      ONE_TAKER_DOCUMENT,
    'Exactly one taker document is required',
  );

const serviceSchema = z.object({
  providedAtMunicipalityCode: ibgeCode,
  nationalTaxCode: z.string().regex(DPS_PATTERN.NATIONAL_TAX_CODE),
  description: z.string().min(1).max(DPS_LIMIT.DESCRIPTION_MAX),
  nbs: z.string().regex(DPS_PATTERN.NBS).optional(),
});

const valuesSchema = z.object({
  serviceAmount: money,
  issTaxation: z.enum(ISS_TAXATION_CODES),
  issWithheld: z.enum(ISS_WITHHOLDING_CODES),
  totalTaxPercentage: z.string().regex(DPS_PATTERN.TAX_PERCENTAGE).optional(),
  totalTaxIndicator: z.literal(NO_TAX_TOTAL_INDICATOR).optional(),
});

export const dpsInputSchema = z
  .object({
    environment: z.enum(NFSE_ENVIRONMENTS),
    municipalityCode: ibgeCode,
    contributor: contributorSchema,
    series: z.string().regex(DPS_PATTERN.SERIES),
    substitution: substitutionSchema.optional(),
    number: z.string().regex(DPS_PATTERN.NUMBER),
    issuedAt,
    competenceDate: day,
    applicationVersion: z
      .string()
      .min(1)
      .max(DPS_LIMIT.APPLICATION_VERSION_MAX)
      .default(DEFAULT_APPLICATION_VERSION),
    taker: takerSchema.optional(),
    service: serviceSchema,
    values: valuesSchema,
  })
  .strict()
  .superRefine((input, context) => {
    const { values, contributor } = input;
    const isMeEpp =
      contributor.simpleNationalOption === SIMPLE_NATIONAL_OPTION.ME_EPP;
    const hasPercentage = values.totalTaxPercentage !== undefined;
    const hasIndicator = values.totalTaxIndicator !== undefined;

    if (hasPercentage === hasIndicator) {
      context.addIssue({
        code: 'custom',
        message:
          'Specify exactly one of totalTaxPercentage or totalTaxIndicator',
        path: ['values'],
      });
    }

    if (hasIndicator && isMeEpp) {
      context.addIssue({
        code: 'custom',
        message:
          'totalTaxIndicator is not allowed for ME/EPP Simples Nacional contributors; use totalTaxPercentage',
        path: ['values', 'totalTaxIndicator'],
      });
    }

    if (hasPercentage && !isMeEpp) {
      context.addIssue({
        code: 'custom',
        message: 'totalTaxPercentage requires a Simples Nacional contributor',
        path: ['values', 'totalTaxPercentage'],
      });
    }

    if (isMeEpp && !contributor.simpleNationalTaxRegime) {
      context.addIssue({
        code: 'custom',
        message:
          'simpleNationalTaxRegime is required for Simples Nacional contributors',
        path: ['contributor', 'simpleNationalTaxRegime'],
      });
    }
  });

export type DpsInput = z.infer<typeof dpsInputSchema>;

export const DPS_ERROR = {
  INVALID_DPS: 'invalid_dps',
  SCHEMA_UNAVAILABLE: 'schema_unavailable',
  SCHEMA_INVALID: 'schema_invalid',
  SIGNATURE_FAILED: 'signature_failed',
  TOOL_UNAVAILABLE: 'tool_unavailable',
} as const;

export type DpsErrorCode = (typeof DPS_ERROR)[keyof typeof DPS_ERROR];

export class DpsError extends DomainError<DpsErrorCode> {
  constructor(code: DpsErrorCode) {
    super(code);
  }
}

export interface PreparedDps {
  id: string;
  layout: string;
  signedXml: Buffer;
  sha256: string;
}
