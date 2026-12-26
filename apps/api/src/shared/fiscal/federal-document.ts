import { DomainError } from '../errors/domain-error';

export const FEDERAL_DOCUMENT_TYPE = { CPF: 'cpf', CNPJ: 'cnpj' } as const;

export type FederalDocumentType =
  (typeof FEDERAL_DOCUMENT_TYPE)[keyof typeof FEDERAL_DOCUMENT_TYPE];

export interface FederalDocument {
  type: FederalDocumentType;
  value: string;
}

export const FEDERAL_DOCUMENT_ERROR = {
  INVALID: 'invalid_federal_document',
} as const;

export type FederalDocumentErrorCode =
  (typeof FEDERAL_DOCUMENT_ERROR)[keyof typeof FEDERAL_DOCUMENT_ERROR];

export class FederalDocumentError extends DomainError<FederalDocumentErrorCode> {
  constructor() {
    super(FEDERAL_DOCUMENT_ERROR.INVALID);
  }
}

const CPF_PATTERN = /^\d{11}$/;
const CNPJ_PATTERN = /^[0-9A-Z]{12}[0-9]{2}$/;
const REPEATED_CHARACTER_PATTERN = /^(.)\1+$/;

const CPF_BASE_LENGTH = 9;
const CNPJ_BASE_LENGTH = 12;
const CHECK_DIGITS = 2;

const MODULUS = 11;
const CPF_REMAINDER_FACTOR = 10;
const CPF_ZERO_REMAINDER = 10;
const CNPJ_ZERO_REMAINDER_LIMIT = 2;
const ASCII_ZERO = 48;
const CNPJ_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function cpfCheckDigit(base: string): number {
  const firstWeight = base.length + 1;
  const sum = Array.from(base).reduce(
    (total, char, index) => total + Number(char) * (firstWeight - index),
    0,
  );
  const remainder = (sum * CPF_REMAINDER_FACTOR) % MODULUS;
  return remainder === CPF_ZERO_REMAINDER ? 0 : remainder;
}

function cnpjCharacterValue(char: string): number {
  return char.charCodeAt(0) - ASCII_ZERO;
}

function cnpjCheckDigit(base: string): number {
  const weights = CNPJ_WEIGHTS.slice(CNPJ_WEIGHTS.length - base.length);
  const sum = Array.from(base).reduce(
    (total, char, index) => total + cnpjCharacterValue(char) * weights[index],
    0,
  );
  const remainder = sum % MODULUS;
  return remainder < CNPJ_ZERO_REMAINDER_LIMIT ? 0 : MODULUS - remainder;
}

function hasValidCheckDigits(
  value: string,
  baseLength: number,
  checkDigit: (base: string) => number,
): boolean {
  if (REPEATED_CHARACTER_PATTERN.test(value)) return false;

  for (let offset = 0; offset < CHECK_DIGITS; offset += 1) {
    const end = baseLength + offset;
    if (Number(value[end]) !== checkDigit(value.slice(0, end))) return false;
  }

  return true;
}

export function parseFederalDocument(raw: string): FederalDocument {
  const value = raw.trim().toUpperCase();

  if (CPF_PATTERN.test(value)) {
    if (!hasValidCheckDigits(value, CPF_BASE_LENGTH, cpfCheckDigit)) {
      throw new FederalDocumentError();
    }
    return { type: FEDERAL_DOCUMENT_TYPE.CPF, value };
  }

  if (CNPJ_PATTERN.test(value)) {
    if (!hasValidCheckDigits(value, CNPJ_BASE_LENGTH, cnpjCheckDigit)) {
      throw new FederalDocumentError();
    }
    return { type: FEDERAL_DOCUMENT_TYPE.CNPJ, value };
  }

  throw new FederalDocumentError();
}

export function isFederalDocument(
  value: string,
  type: FederalDocumentType,
): boolean {
  try {
    return parseFederalDocument(value).type === type;
  } catch (error) {
    if (error instanceof FederalDocumentError) return false;
    throw error;
  }
}

const INSCRIPTION_LENGTH = 14;
const INSCRIPTION_PAD = '0';

export const INSCRIPTION_TYPE_CODE = {
  cpf: '1',
  cnpj: '2',
} as const satisfies Record<FederalDocumentType, string>;

const DOCUMENT_ELEMENT = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
} as const satisfies Record<FederalDocumentType, string>;

export function paddedInscription(document: FederalDocument): string {
  return document.value.padStart(INSCRIPTION_LENGTH, INSCRIPTION_PAD);
}

export function documentElementName(
  type: FederalDocumentType,
  suffix = '',
): string {
  return `${DOCUMENT_ELEMENT[type]}${suffix}`;
}
