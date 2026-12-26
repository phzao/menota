'use server';

import { redirect } from 'next/navigation';

import type { NfseEnvironment, ValidationDetail } from '@/lib/api-types';
import { NO_TAX_TOTAL_INDICATOR } from '@/lib/fiscal-options';
import { fieldErrors } from '@/lib/form-errors';
import type {
  ApiKeyState,
  CertificateCheckState,
  FormState,
} from '@/lib/form-state';
import {
  EMPTY_FORM_STATE,
  formText,
  optional,
  textValues,
} from '@/lib/form-state';
import { normalizePercentage, onlyDocumentCharacters } from '@/lib/format';
import { certificateCheckStates, errorMessage } from '@/lib/messages';
import { returnPath, withNotice } from '@/lib/return-path';
import type { ServiceTemplateRequest } from '@/lib/server/local-api';
import {
  changeEnvironment,
  checkCertificate,
  createApiKey,
  createServiceTemplate,
  deactivateServiceTemplate,
  decideNumbering,
  revokeApiKey,
  rotateApiKey,
  rotatePanelCredential,
  saveCertificate,
  saveIssuer,
  serviceTemplate,
  updateServiceTemplate,
} from '@/lib/server/local-api';

const WIZARD = '/assistente';
const SETTINGS = '/configuracoes';
const MAX_PFX_BYTES = 1_048_576;
const CERTIFICATE_REJECTED = 'certificate_rejected';
const TAX_TOTAL_PERCENTAGE = 'percentage';
const PRODUCTION: NfseEnvironment = 'production';
const RESTRICTED: NfseEnvironment = 'restricted';
const CREDENTIAL_PROFILES = new Set(['integration', 'operator', 'admin']);

const ISSUER_FIELDS = [
  'document',
  'municipalityCode',
  'municipalRegistration',
  'simpleNationalOption',
  'specialRegime',
  'simpleNationalTaxRegime',
] as const;

const TEMPLATE_FIELDS = [
  'templateId',
  'name',
  'nationalTaxCode',
  'nbs',
  'description',
  'providedAtMunicipalityCode',
  'issTaxation',
  'issWithheld',
  'taxTotalKind',
  'totalTaxPercentage',
  'active',
] as const;

function failed(
  error: string,
  values: Record<string, string>,
  details: readonly ValidationDetail[] = [],
): FormState {
  return {
    ...EMPTY_FORM_STATE,
    error: errorMessage(error, details),
    fields: fieldErrors(details),
    values,
  };
}

export async function saveIssuerAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = textValues(form, ISSUER_FIELDS);
  const result = await saveIssuer({
    document: onlyDocumentCharacters(values.document),
    municipalityCode: values.municipalityCode,
    municipalRegistration: optional(values.municipalRegistration),
    simpleNationalOption: values.simpleNationalOption,
    specialRegime: values.specialRegime,
    simpleNationalTaxRegime: optional(values.simpleNationalTaxRegime),
  });
  if (!result.ok) return failed(result.error, values, result.details);
  redirect(
    withNotice(returnPath(form.get('returnTo'), WIZARD), 'ok', 'issuer_saved'),
  );
}

export async function saveCertificateAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const file = form.get('certificate');
  const password = form.get('password');
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    typeof password !== 'string'
  ) {
    return {
      ...EMPTY_FORM_STATE,
      error: 'Escolha o arquivo .pfx e informe a senha.',
    };
  }
  if (file.size > MAX_PFX_BYTES) {
    return {
      ...EMPTY_FORM_STATE,
      error: 'O arquivo passa de 1 MB; não parece um certificado A1.',
    };
  }

  const result = await saveCertificate({
    pfxBase64: Buffer.from(await file.arrayBuffer()).toString('base64'),
    password,
  });
  if (!result.ok) {
    const failedCheck =
      result.error === CERTIFICATE_REJECTED
        ? (result.details[0]?.code ?? null)
        : null;
    return {
      ...EMPTY_FORM_STATE,
      error: errorMessage(result.error),
      checks: failedCheck ? certificateCheckStates(failedCheck) : null,
    };
  }
  redirect(
    withNotice(
      returnPath(form.get('returnTo'), WIZARD),
      'ok',
      'certificate_saved',
    ),
  );
}

function templateRequest(
  values: Record<string, string>,
): ServiceTemplateRequest {
  const percentage = values.taxTotalKind === TAX_TOTAL_PERCENTAGE;
  return {
    name: values.name,
    nationalTaxCode: values.nationalTaxCode,
    nbs: optional(values.nbs),
    description: values.description,
    providedAtMunicipalityCode: optional(values.providedAtMunicipalityCode),
    issTaxation: values.issTaxation,
    issWithheld: values.issWithheld,
    totalTaxPercentage: percentage
      ? normalizePercentage(values.totalTaxPercentage)
      : null,
    totalTaxIndicator: percentage ? null : NO_TAX_TOTAL_INDICATOR,
    active: values.templateId ? values.active === 'on' : true,
  };
}

export async function saveTemplateAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = textValues(form, TEMPLATE_FIELDS);
  const body = templateRequest(values);
  const result = values.templateId
    ? await updateServiceTemplate(values.templateId, body)
    : await createServiceTemplate(body);
  if (!result.ok) return failed(result.error, values, result.details);
  redirect(
    withNotice(
      returnPath(form.get('returnTo'), WIZARD),
      'ok',
      'template_saved',
    ),
  );
}

export async function deactivateTemplateAction(form: FormData): Promise<void> {
  const result = await deactivateServiceTemplate(
    String(form.get('templateId')),
  );
  redirect(
    withNotice(
      SETTINGS,
      result.ok ? 'ok' : 'erro',
      result.ok ? 'template_deactivated' : result.error,
    ),
  );
}

export async function reactivateTemplateAction(form: FormData): Promise<void> {
  const id = String(form.get('templateId'));
  const current = await serviceTemplate(id);
  const result = current.ok
    ? await updateServiceTemplate(id, {
        name: current.data.name,
        nationalTaxCode: current.data.nationalTaxCode,
        nbs: current.data.nbs,
        description: current.data.description,
        providedAtMunicipalityCode: current.data.providedAtMunicipalityCode,
        issTaxation: current.data.issTaxation,
        issWithheld: current.data.issWithheld,
        totalTaxPercentage: current.data.totalTaxPercentage,
        totalTaxIndicator: current.data.totalTaxIndicator,
        active: true,
      })
    : current;
  redirect(
    withNotice(
      SETTINGS,
      result.ok ? 'ok' : 'erro',
      result.ok ? 'template_reactivated' : result.error,
    ),
  );
}

export async function checkCertificateAction(
  _previous: CertificateCheckState,
  form: FormData,
): Promise<CertificateCheckState> {
  const environment =
    form.get('environment') === PRODUCTION ? PRODUCTION : RESTRICTED;
  const result = await checkCertificate(environment);
  return result.ok
    ? { error: null, result: result.data }
    : { error: errorMessage(result.error, result.details), result: null };
}

export async function enableProductionAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const confirmDocument = onlyDocumentCharacters(
    String(form.get('confirmDocument') ?? ''),
  );
  const result = await changeEnvironment({
    environment: PRODUCTION,
    confirmDocument,
  });
  if (!result.ok) {
    return {
      ...EMPTY_FORM_STATE,
      error: errorMessage(result.error, result.details),
    };
  }
  redirect(withNotice(SETTINGS, 'ok', 'production_enabled'));
}

export async function switchToRestrictedAction(): Promise<void> {
  const result = await changeEnvironment({ environment: RESTRICTED });
  if (!result.ok) redirect(withNotice(SETTINGS, 'erro', result.error));

  const pending = result.data.pendingTransmissions;
  const total = pending ? pending.issuances + pending.events : 0;
  redirect(
    `${withNotice(SETTINGS, 'ok', 'restricted_enabled')}&vigentes=${total}`,
  );
}

export async function createApiKeyAction(
  _previous: ApiKeyState,
  form: FormData,
): Promise<ApiKeyState> {
  const profile = String(form.get('profile'));
  if (!CREDENTIAL_PROFILES.has(profile))
    return { error: 'Escolha o perfil da chave.', apiKey: null };
  const result = await createApiKey(profile);
  return result.ok
    ? { error: null, apiKey: result.data.apiKey }
    : { error: errorMessage(result.error), apiKey: null };
}

export async function rotateApiKeyAction(
  _previous: ApiKeyState,
  form: FormData,
): Promise<ApiKeyState> {
  const result = await rotateApiKey(formText(form, 'keyId'));
  return result.ok
    ? { error: null, apiKey: result.data.apiKey }
    : { error: errorMessage(result.error), apiKey: null };
}

export async function revokeApiKeyAction(form: FormData): Promise<void> {
  const result = await revokeApiKey(String(form.get('keyId')));
  redirect(
    withNotice(
      SETTINGS,
      result.ok ? 'ok' : 'erro',
      result.ok ? 'api_key_revoked' : result.error,
    ),
  );
}

export async function rotatePanelCredentialAction(): Promise<void> {
  const result = await rotatePanelCredential();
  redirect(
    withNotice(
      SETTINGS,
      result.ok ? 'ok' : 'erro',
      result.ok ? 'panel_rotated' : result.error,
    ),
  );
}

const NEW_SERIES = 'new_series';
const CONTINUE_SERIES = 'continue_series';
const CONFIRMED = 'on';

export async function decideNumberingAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const decision =
    form.get('decision') === CONTINUE_SERIES ? CONTINUE_SERIES : NEW_SERIES;
  const series = String(form.get('series') ?? '').trim();
  if (form.get('confirm') !== CONFIRMED) {
    return {
      ...EMPTY_FORM_STATE,
      error: errorMessage('confirmation_required'),
      values: { series },
    };
  }
  const result = await decideNumbering({
    decision,
    ...(decision === NEW_SERIES ? { series } : {}),
    confirm: true,
  });
  if (!result.ok) {
    return {
      ...EMPTY_FORM_STATE,
      error: errorMessage(result.error),
      values: { series },
    };
  }
  redirect(withNotice(SETTINGS, 'ok', 'numbering_decided'));
}
