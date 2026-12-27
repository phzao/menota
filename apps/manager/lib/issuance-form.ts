import type { NfseEnvironment } from './api-types';
import { isCivilDate } from './civil-date.ts';
import { takerDocument } from './document.ts';

export interface IssueFormValues {
  templateId: string;
  description: string;
  amount: string;
  competenceDate: string;
  takerDocument: string;
  takerName: string;
}

export interface IssueContext {
  contributorId: string;
  environment: NfseEnvironment;
  series: string;
  templateUpdatedAt?: string;
  issuedAt: string;
}

export interface ReviewedTemplate {
  updatedAt: string;
  name: string;
  description: string;
}

export interface IssueReview {
  environment: NfseEnvironment;
  series: string;
  issuedAt: string;
  template: ReviewedTemplate | null;
}

export type ReviewProblem =
  'environment_changed' | 'series_changed' | 'review_expired';

const MAX_REVIEW_AGE_MS = 30 * 60 * 1000;
const MAX_REVIEW_FUTURE_MS = 2 * 60 * 1000;
export const ISSUED_AT_MARGIN_SECONDS = 60;
const MS_PER_SECOND = 1000;
const ISSUED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/;

export type IssueFormErrors = Partial<Record<keyof IssueFormValues, string>>;

const BRASILIA_OFFSET_HOURS = 3;
const MS_PER_HOUR = 3_600_000;
const BRASILIA_SUFFIX = '-03:00';
const ISO_DATE_LENGTH = 10;
const ISO_SECONDS_LENGTH = 19;
const TAKER_NAME_MAX = 150;
const DESCRIPTION_MAX = 2000;
const CURRENCY_PREFIX = /^R\$\s*/i;
const BRAZILIAN_AMOUNT = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;
const DOT_DECIMAL_AMOUNT = /^(\d+)\.(\d{1,2})$/;
const THOUSANDS_SEPARATOR = /\./g;
const LEADING_ZEROS = /^0+(?=\d)/;
const MAX_INTEGER_DIGITS = 13;
const DECIMALS = 2;
const DOCUMENT_PUNCTUATION = /[\s./-]/g;

function brasiliaClock(now: Date): string {
  return new Date(
    now.getTime() - BRASILIA_OFFSET_HOURS * MS_PER_HOUR,
  ).toISOString();
}

export function brasiliaTimestamp(now: Date): string {
  return `${brasiliaClock(now).slice(0, ISO_SECONDS_LENGTH)}${BRASILIA_SUFFIX}`;
}

export function brasiliaDate(now: Date): string {
  return brasiliaClock(now).slice(0, ISO_DATE_LENGTH);
}

export function parseAmount(input: string): string | null {
  const text = input.trim().replace(CURRENCY_PREFIX, '');
  const match = BRAZILIAN_AMOUNT.exec(text) ?? DOT_DECIMAL_AMOUNT.exec(text);
  if (!match) return null;
  const [, grouped = '', fraction = ''] = match;
  const integer = grouped
    .replace(THOUSANDS_SEPARATOR, '')
    .replace(LEADING_ZEROS, '');
  if (integer.length > MAX_INTEGER_DIGITS) return null;
  const amount = `${integer}.${fraction.padEnd(DECIMALS, '0')}`;
  return Number(amount) > 0 ? amount : null;
}

export function unmaskedDocument(value: string): string {
  return value.replace(DOCUMENT_PUNCTUATION, '').toUpperCase();
}

export function issueFormErrors(
  values: IssueFormValues,
  now: Date,
): IssueFormErrors {
  const errors: IssueFormErrors = {};
  if (!values.templateId) errors.templateId = 'Escolha um serviço.';
  if (values.description.length > DESCRIPTION_MAX) {
    errors.description = `No máximo ${DESCRIPTION_MAX} caracteres.`;
  }
  if (parseAmount(values.amount) === null)
    errors.amount = 'Informe um valor maior que zero. Ex.: 1.500,00';
  if (!isCivilDate(values.competenceDate)) {
    errors.competenceDate = 'Informe uma data de competência válida.';
  } else if (values.competenceDate > brasiliaDate(now)) {
    errors.competenceDate = 'A competência não pode ser futura.';
  }
  if (!takerDocument(unmaskedDocument(values.takerDocument))) {
    errors.takerDocument =
      'CPF ou CNPJ inválido (confira os dígitos verificadores).';
  }
  const name = values.takerName.trim();
  if (!name || name.length > TAKER_NAME_MAX) {
    errors.takerName = `Informe o nome do tomador (até ${TAKER_NAME_MAX} caracteres).`;
  }
  return errors;
}

export function issuanceRequest(
  values: IssueFormValues,
  context: IssueContext,
): unknown {
  const description = values.description.trim();
  return {
    contributorId: context.contributorId,
    environment: context.environment,
    series: context.series,
    issuedAt: context.issuedAt,
    competenceDate: values.competenceDate,
    serviceTemplateId: values.templateId,
    ...(context.templateUpdatedAt
      ? { serviceTemplateUpdatedAt: context.templateUpdatedAt }
      : {}),
    taker: {
      ...takerDocument(unmaskedDocument(values.takerDocument)),
      name: values.takerName.trim(),
    },
    ...(description ? { service: { description } } : {}),
    values: { serviceAmount: parseAmount(values.amount) },
  };
}

export function sefinIssuedAt(now: Date, skewSeconds: number | null): Date {
  const behindSeconds = (skewSeconds ?? 0) + ISSUED_AT_MARGIN_SECONDS;
  return new Date(now.getTime() - behindSeconds * MS_PER_SECOND);
}

export function issueReview(
  environment: NfseEnvironment,
  series: string,
  now: Date,
  skewSeconds: number | null = null,
  template: ReviewedTemplate | null = null,
): IssueReview {
  return {
    environment,
    series,
    issuedAt: brasiliaTimestamp(sefinIssuedAt(now, skewSeconds)),
    template,
  };
}

export function reviewProblem(
  reviewed: IssueReview,
  current: Pick<IssueReview, 'environment' | 'series'>,
  now: Date,
): ReviewProblem | null {
  if (reviewed.environment !== current.environment)
    return 'environment_changed';
  if (reviewed.series !== current.series) return 'series_changed';
  const issuedAt = ISSUED_AT.test(reviewed.issuedAt)
    ? Date.parse(reviewed.issuedAt)
    : Number.NaN;
  const age = now.getTime() - issuedAt;
  return Number.isNaN(issuedAt) ||
    age < -MAX_REVIEW_FUTURE_MS ||
    age > MAX_REVIEW_AGE_MS
    ? 'review_expired'
    : null;
}
