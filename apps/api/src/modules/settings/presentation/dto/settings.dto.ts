import { z } from 'zod';

import { NFSE_ENVIRONMENTS } from '@config/app-config';

import { CREDENTIAL_PROFILES } from '@modules/access/domain/access.types';

const MAX_TEXT = 64;
const MAX_PASSWORD = 256;
const MAX_PFX_BASE64 = 1_500_000;

export const companySchema = z.strictObject({
  document: z.string().trim().min(1).max(MAX_TEXT),
  municipalityCode: z.string().trim().min(1).max(MAX_TEXT),
  municipalRegistration: z.string().trim().max(MAX_TEXT).nullish(),
  simpleNationalOption: z.string().trim().min(1).max(MAX_TEXT),
  specialRegime: z.string().trim().min(1).max(MAX_TEXT),
  simpleNationalTaxRegime: z.string().trim().max(MAX_TEXT).nullish(),
});

export type CompanyRequest = z.infer<typeof companySchema>;

export const certificateUploadSchema = z.strictObject({
  pfxBase64: z.string().min(1).max(MAX_PFX_BASE64),
  password: z.string().min(1).max(MAX_PASSWORD),
});

export type CertificateUploadRequest = z.infer<typeof certificateUploadSchema>;

export const certificateCheckSchema = z.strictObject({
  environment: z.enum(NFSE_ENVIRONMENTS).optional(),
});

export type CertificateCheckRequest = z.infer<typeof certificateCheckSchema>;

export const environmentChangeSchema = z.strictObject({
  environment: z.enum(NFSE_ENVIRONMENTS),
  confirmDocument: z.string().trim().max(MAX_TEXT).optional(),
});

export type EnvironmentChangeRequest = z.infer<typeof environmentChangeSchema>;

export const apiKeyCreationSchema = z.strictObject({
  profile: z.enum(CREDENTIAL_PROFILES),
});

export type ApiKeyCreationRequest = z.infer<typeof apiKeyCreationSchema>;

export const keyIdSchema = z.uuid();
