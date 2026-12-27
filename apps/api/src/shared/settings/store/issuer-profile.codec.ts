import { z } from 'zod';

import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';
import {
  FEDERAL_DOCUMENT_TYPE,
  FederalDocumentError,
  parseFederalDocument,
} from '@shared/fiscal/federal-document';

import {
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIME_CODES,
  SPECIAL_REGIME_CODES,
} from '@modules/dps/domain/dps.constants';
import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

const storedIssuerSchema = z.strictObject({
  document: z.strictObject({
    type: z.enum([FEDERAL_DOCUMENT_TYPE.CPF, FEDERAL_DOCUMENT_TYPE.CNPJ]),
    value: z.string(),
  }),
  municipalityCode: z.string(),
  municipalRegistration: z.string().nullable(),
  simpleNationalOption: z.enum(SIMPLE_NATIONAL_OPTIONS),
  specialRegime: z.enum(SPECIAL_REGIME_CODES),
  simpleNationalTaxRegime: z.enum(SIMPLE_NATIONAL_TAX_REGIME_CODES).nullable(),
});

export function encodeIssuerProfile(
  issuer: IssuerProfile,
): Record<string, unknown> {
  return { ...issuer, document: { ...issuer.document } };
}

export function decodeIssuerProfile(stored: unknown): IssuerProfile | null {
  if (stored === null || stored === undefined) return null;

  const parsed = storedIssuerSchema.safeParse(stored);
  if (!parsed.success) {
    throw new DataIntegrityError(DATA_INTEGRITY_ERROR.INVALID_STORED_SETTINGS);
  }

  try {
    const document = parseFederalDocument(parsed.data.document.value);
    if (document.type !== parsed.data.document.type) {
      throw new DataIntegrityError(
        DATA_INTEGRITY_ERROR.INVALID_STORED_SETTINGS,
      );
    }
    return { ...parsed.data, document };
  } catch (error) {
    if (error instanceof FederalDocumentError) {
      throw new DataIntegrityError(
        DATA_INTEGRITY_ERROR.INVALID_STORED_SETTINGS,
      );
    }
    throw error;
  }
}
