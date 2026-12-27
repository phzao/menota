import 'server-only';

import {
  hasApiKey,
  isApiKeyListItem,
  isCertificateCheck,
  isEnvironmentChange,
  isIssuedApiKey,
  isLocalStatus,
  isRestoreSummary,
  isServiceTemplate,
  listOf,
} from '../api-guards';
import type {
  ApiKeyListItem,
  CertificateCheck,
  EnvironmentChangeResult,
  IssuedApiKey,
  LocalStatus,
  NfseEnvironment,
  RestoreSummary,
  ServiceTemplate,
} from '../api-types';

import type { ApiResult } from './api';
import { api, apiRaw, apiWithoutContent } from './api';

export interface IssuerRequest {
  document: string;
  municipalityCode: string;
  municipalRegistration?: string | null;
  simpleNationalOption: string;
  specialRegime: string;
  simpleNationalTaxRegime?: string | null;
}

export interface CertificateRequest {
  pfxBase64: string;
  password: string;
}

export interface ServiceTemplateRequest {
  name: string;
  nationalTaxCode: string;
  nbs?: string | null;
  description: string;
  providedAtMunicipalityCode?: string | null;
  issTaxation: string;
  issWithheld: string;
  totalTaxPercentage?: string | null;
  totalTaxIndicator?: string | null;
  active?: boolean;
}

export function localStatus(): Promise<ApiResult<LocalStatus>> {
  return api({ method: 'GET', path: '/v1/local/status' }, isLocalStatus);
}

export function saveIssuer(
  body: IssuerRequest,
): Promise<ApiResult<LocalStatus>> {
  return api({ method: 'PUT', path: '/v1/local/issuer', body }, isLocalStatus);
}

export function saveCertificate(
  body: CertificateRequest,
): Promise<ApiResult<LocalStatus>> {
  return api(
    { method: 'POST', path: '/v1/local/certificate', body },
    isLocalStatus,
  );
}

export function serviceTemplates(
  includeInactive = false,
): Promise<ApiResult<ServiceTemplate[]>> {
  const query = includeInactive ? '?includeInactive=true' : '';
  return api(
    { method: 'GET', path: `/v1/local/service-templates${query}` },
    listOf(isServiceTemplate),
  );
}

export function createServiceTemplate(
  body: ServiceTemplateRequest,
): Promise<ApiResult<ServiceTemplate>> {
  return api(
    { method: 'POST', path: '/v1/local/service-templates', body },
    isServiceTemplate,
  );
}

const templatePath = (id: string) =>
  `/v1/local/service-templates/${encodeURIComponent(id)}`;

export function serviceTemplate(
  id: string,
): Promise<ApiResult<ServiceTemplate>> {
  return api({ method: 'GET', path: templatePath(id) }, isServiceTemplate);
}

export function updateServiceTemplate(
  id: string,
  body: ServiceTemplateRequest,
): Promise<ApiResult<ServiceTemplate>> {
  return api(
    { method: 'PUT', path: templatePath(id), body },
    isServiceTemplate,
  );
}

export function deactivateServiceTemplate(
  id: string,
): Promise<ApiResult<ServiceTemplate>> {
  return api({ method: 'DELETE', path: templatePath(id) }, isServiceTemplate);
}

export function checkCertificate(
  environment: NfseEnvironment,
): Promise<ApiResult<CertificateCheck>> {
  return api(
    {
      method: 'POST',
      path: '/v1/local/certificate/check',
      body: { environment },
    },
    isCertificateCheck,
  );
}

export function changeEnvironment(body: {
  environment: NfseEnvironment;
  confirmDocument?: string;
}): Promise<ApiResult<EnvironmentChangeResult>> {
  return api(
    { method: 'PUT', path: '/v1/local/environment', body },
    isEnvironmentChange,
  );
}

export function apiKeys(): Promise<ApiResult<ApiKeyListItem[]>> {
  return api(
    { method: 'GET', path: '/v1/local/api-keys' },
    listOf(isApiKeyListItem),
  );
}

export function createApiKey(
  profile: string,
): Promise<ApiResult<IssuedApiKey>> {
  return api(
    { method: 'POST', path: '/v1/local/api-keys', body: { profile } },
    isIssuedApiKey,
  );
}

export function rotateApiKey(
  keyId: string,
): Promise<ApiResult<{ apiKey: string }>> {
  return api(
    {
      method: 'POST',
      path: `/v1/local/api-keys/${encodeURIComponent(keyId)}/rotate`,
    },
    hasApiKey,
  );
}

export function revokeApiKey(keyId: string): Promise<ApiResult<void>> {
  return apiWithoutContent({
    method: 'DELETE',
    path: `/v1/local/api-keys/${encodeURIComponent(keyId)}`,
  });
}

export function rotatePanelCredential(): Promise<ApiResult<void>> {
  return apiWithoutContent({
    method: 'POST',
    path: '/v1/local/panel-credential/rotate',
  });
}

export function exportBackup(password: string): ReturnType<typeof apiRaw> {
  return apiRaw({
    method: 'POST',
    path: '/v1/local/backups',
    body: { password },
  });
}

export function restoreBackup(
  archive: Uint8Array<ArrayBuffer>,
  password: string,
): Promise<ApiResult<RestoreSummary>> {
  return api(
    {
      method: 'POST',
      path: '/v1/local/restore',
      binaryBody: archive,
      headers: {
        'X-Backup-Password': Buffer.from(password, 'utf8').toString(
          'base64url',
        ),
      },
    },
    isRestoreSummary,
  );
}

export function decideNumbering(body: {
  decision: 'new_series' | 'continue_series';
  series?: string;
  confirm: true;
}): Promise<ApiResult<void>> {
  return apiWithoutContent({ method: 'PUT', path: '/v1/local/series', body });
}
