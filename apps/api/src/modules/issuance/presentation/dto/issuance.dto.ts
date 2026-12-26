import { z } from 'zod';

import { NFSE_ENVIRONMENTS } from '@config/app-config';

import { NFSE_ACCESS_KEY_PATTERN } from '@shared/fiscal/fiscal-codes';
import { isCivilDate } from '@shared/time/civil-date';

import {
  DPS_LIMIT,
  SUBSTITUTION_REASON_CODES,
} from '@modules/dps/domain/dps.constants';

import {
  IDEMPOTENCY_KEY_PATTERN,
  RESOLUTION_EVIDENCE_MAX_LENGTH,
  RESOLUTION_EVIDENCE_MIN_LENGTH,
} from '../../domain/issuance.constants';
import {
  ISSUANCE_STATES,
  issuanceInputSchema,
  issuanceRequestSchema,
  LISTED_STATUS,
  MANUAL_OUTCOMES,
  PENDING_FILTER,
} from '../../domain/issuance.types';

export { issuanceInputSchema };

export const operationIdSchema = z.string().uuid();

export const idempotencyKeySchema = z.string().regex(IDEMPOTENCY_KEY_PATTERN);

export const resolutionSchema = z
  .object({
    outcome: z.enum(MANUAL_OUTCOMES),
    evidence: z
      .string()
      .trim()
      .min(RESOLUTION_EVIDENCE_MIN_LENGTH)
      .max(RESOLUTION_EVIDENCE_MAX_LENGTH),
    accessKey: z.string().regex(NFSE_ACCESS_KEY_PATTERN).optional(),
  })
  .strict();

export type ResolutionRequest = z.infer<typeof resolutionSchema>;

export const certificateDecisionSchema = z.strictObject({
  evidence: z
    .string()
    .trim()
    .min(RESOLUTION_EVIDENCE_MIN_LENGTH)
    .max(RESOLUTION_EVIDENCE_MAX_LENGTH),
});

export type CertificateDecisionRequest = z.infer<
  typeof certificateDecisionSchema
>;

// Clients could already discard a cancellation without a body.
export const eventDiscardSchema = certificateDecisionSchema.partial().nullish();

export type EventDiscardRequest = z.infer<typeof eventDiscardSchema>;

const civilDate = z.string().refine(isCivilDate, 'The date does not exist');
const TAKER_DOCUMENT = /^[0-9A-Z]{11,14}$/;
const FIRST_PAGE = 1;
const MAX_PAGE = 100_000;
const LISTED_STATUSES = [
  ...ISSUANCE_STATES,
  LISTED_STATUS.CANCELLED,
  PENDING_FILTER,
] as const;

export const operationListSchema = z.strictObject({
  from: civilDate.optional(),
  to: civilDate.optional(),
  taker: z.string().trim().toUpperCase().regex(TAKER_DOCUMENT).optional(),
  state: z.enum(LISTED_STATUSES).optional(),
  page: z.coerce
    .number()
    .int()
    .min(FIRST_PAGE)
    .max(MAX_PAGE)
    .default(FIRST_PAGE),
});

export type OperationListRequest = z.infer<typeof operationListSchema>;

const SERVICE_AMOUNT = /^\d{1,13}\.\d{2}$/;

export const similarOperationsSchema = z.strictObject({
  contributorId: z.uuid(),
  environment: z.enum(NFSE_ENVIRONMENTS),
  taker: z.string().trim().toUpperCase().regex(TAKER_DOCUMENT),
  amount: z.string().regex(SERVICE_AMOUNT),
});

export type SimilarOperationsRequest = z.infer<typeof similarOperationsSchema>;

export const substitutionSchema = z.strictObject({
  input: issuanceRequestSchema,
  reasonCode: z.enum(SUBSTITUTION_REASON_CODES),
  reason: z
    .string()
    .min(DPS_LIMIT.SUBSTITUTION_REASON_MIN)
    .max(DPS_LIMIT.SUBSTITUTION_REASON_MAX)
    .optional(),
});

export type SubstitutionRequest = z.infer<typeof substitutionSchema>;
