export const SIMPLE_NATIONAL_OPTION = {
  NOT_OPTANT: '1',
  MEI: '2',
  ME_EPP: '3',
} as const;

export const SIMPLE_NATIONAL_OPTIONS = [
  SIMPLE_NATIONAL_OPTION.NOT_OPTANT,
  SIMPLE_NATIONAL_OPTION.MEI,
  SIMPLE_NATIONAL_OPTION.ME_EPP,
] as const;

export const SPECIAL_REGIME_CODES = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
] as const;
export const SIMPLE_NATIONAL_TAX_REGIME_CODES = ['1', '2', '3'] as const;
export const ISS_TAXATION_CODES = ['1', '2', '3', '4'] as const;
export const ISS_WITHHOLDING_CODES = ['1', '2', '3'] as const;

export const SUBSTITUTION_REASON_CODES = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '99',
] as const;

export type SubstitutionReasonCode = (typeof SUBSTITUTION_REASON_CODES)[number];

export const NO_TAX_TOTAL_INDICATOR = '0';
export const ISSUER_IS_PROVIDER = '1';
export const REGULAR_INVOICE_PURPOSE = '0';
export const DESTINATION_IS_TAKER = '0';
export const DEFAULT_APPLICATION_VERSION = 'nfse-api-0.1';

export const DPS_PATTERN = {
  MONEY: /^(0|[1-9]\d{0,12})\.\d{2}$/,
  DATE: /^\d{4}-\d{2}-\d{2}$/,
  ISSUER_CNPJ: /^[0-9A-Z]{12}[0-9]{2}$/,
  CPF: /^\d{11}$/,
  IBGE_CODE: /^\d{7}$/,
  SERIES: /^\d{1,5}$/,
  NUMBER: /^\d{1,15}$/,
  ISSUED_AT:
    /^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d[+-](?:0\d|1[01]):00$/,
  NATIONAL_TAX_CODE: /^\d{6}$/,
  NBS: /^\d{9}$/,
  TAX_PERCENTAGE: /^\d{1,2}\.\d{2}$/,
} as const;

export const DPS_LIMIT = {
  MUNICIPAL_REGISTRATION_MAX: 15,
  APPLICATION_VERSION_MAX: 20,
  TAKER_NAME_MAX: 150,
  DESCRIPTION_MAX: 2000,
  SUBSTITUTION_REASON_MIN: 15,
  SUBSTITUTION_REASON_MAX: 255,
} as const;
