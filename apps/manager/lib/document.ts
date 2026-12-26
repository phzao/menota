const CPF_LENGTH = 11;
const CNPJ = /^[0-9A-Z]{12}\d{2}$/;
const CPF_FIRST_WEIGHTS = [10, 9, 8, 7, 6, 5, 4, 3, 2];
const CPF_SECOND_WEIGHTS = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_SECOND_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const MODULUS = 11;
const LOW_REMAINDER = 2;
const ASCII_ZERO = 48;
const REPEATED = /^(.)\1+$/;
const DIGITS = /^\d+$/;

function checkDigit(characters: string, weights: readonly number[]): number {
  const sum = weights.reduce(
    (total, weight, index) =>
      total + (characters.charCodeAt(index) - ASCII_ZERO) * weight,
    0,
  );
  const remainder = sum % MODULUS;
  return remainder < LOW_REMAINDER ? 0 : MODULUS - remainder;
}

export function isValidCpf(value: string): boolean {
  if (
    value.length !== CPF_LENGTH ||
    !DIGITS.test(value) ||
    REPEATED.test(value)
  )
    return false;
  return (
    checkDigit(value, CPF_FIRST_WEIGHTS) === Number(value[9]) &&
    checkDigit(value, CPF_SECOND_WEIGHTS) === Number(value[10])
  );
}

export function isValidCnpj(value: string): boolean {
  if (!CNPJ.test(value) || REPEATED.test(value)) return false;
  return (
    checkDigit(value, CNPJ_FIRST_WEIGHTS) === Number(value[12]) &&
    checkDigit(value, CNPJ_SECOND_WEIGHTS) === Number(value[13])
  );
}

export type TakerDocument = { cpf: string } | { cnpj: string };

export function takerDocument(value: string): TakerDocument | null {
  if (isValidCpf(value)) return { cpf: value };
  if (isValidCnpj(value)) return { cnpj: value };
  return null;
}

export function documentLabel(value: string): 'CPF' | 'CNPJ' {
  return value.length === CPF_LENGTH ? 'CPF' : 'CNPJ';
}
