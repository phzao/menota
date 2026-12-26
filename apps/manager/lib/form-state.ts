import type { CertificateCheck } from './api-types';
import type { FieldErrors } from './form-errors';
import type { CheckState } from './messages';

export interface FormState {
  error: string | null;
  fields: FieldErrors;
  values: Record<string, string>;
  checks: { label: string; state: CheckState }[] | null;
}

export const EMPTY_FORM_STATE: FormState = {
  error: null,
  fields: {},
  values: {},
  checks: null,
};

export function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function textValues(
  form: FormData,
  names: readonly string[],
): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, formText(form, name)]));
}

export function optional(value: string | undefined): string | null {
  return value ? value : null;
}

export interface CertificateCheckState {
  error: string | null;
  result: CertificateCheck | null;
}

export interface ApiKeyState {
  error: string | null;
  apiKey: string | null;
}
