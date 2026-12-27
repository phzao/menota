import type { AppMode, NfseEnvironment } from '@config/app-config';

import type { Permission } from '@shared/access/permissions';
import type { CertificateErrorCode } from '@shared/certificate/certificate.port';
import type { RevocationAssessment } from '@shared/certificate/revocation';
import { DomainError } from '@shared/errors/domain-error';
import type { ValidationDetail } from '@shared/errors/validation-details';
import type { ClockAssessment } from '@shared/sefin/clock';
import type { PendingTransmissions } from '@shared/settings/store/settings.repository';

import type { CredentialProfile } from '@modules/access/domain/access.types';
import type { CertificateDetails } from '@modules/certificate/domain/certificate-status';
import type { ConnectivityDiagnostic } from '@modules/connectivity/domain/connectivity.types';
import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import type { ProductionChecklist } from './production-checklist';

export const SETTINGS_MANAGEMENT_ERROR = {
  MANAGED_BY_ENVIRONMENT: 'settings_managed_by_environment',
  ISSUER_NOT_CONFIGURED: 'issuer_not_configured',
  DOCUMENT_LOCKED: 'issuer_document_locked',
  INVALID_PROFILE: 'invalid_issuer_profile',
  CERTIFICATE_REJECTED: 'certificate_rejected',
  INVALID_CERTIFICATE_FILE: 'invalid_certificate_file',
  CERTIFICATE_NOT_STORED: 'certificate_not_stored',
  NOT_AUTHORIZED: 'missing_permission',
  CONFIRMATION_MISMATCH: 'production_confirmation_mismatch',
  PRODUCTION_NOT_READY: 'production_not_ready',
  API_KEY_NOT_FOUND: 'api_key_not_found',
  INVALID_DOCUMENT: 'invalid_document',
} as const;

export type SettingsManagementErrorCode =
  (typeof SETTINGS_MANAGEMENT_ERROR)[keyof typeof SETTINGS_MANAGEMENT_ERROR];

export class SettingsManagementError extends DomainError<SettingsManagementErrorCode> {
  constructor(
    code: SettingsManagementErrorCode,
    details?: readonly ValidationDetail[],
  ) {
    super(code, details);
  }
}

export const ISSUER_DOCUMENT_CHANGE = {
  FIRST: 'first',
  SAME: 'same',
  CHANGED: 'changed',
} as const;

export type IssuerDocumentChange =
  (typeof ISSUER_DOCUMENT_CHANGE)[keyof typeof ISSUER_DOCUMENT_CHANGE];

export interface SettingsView {
  mode: AppMode;
  editable: boolean;
  environment: NfseEnvironment;
  issuer: IssuerProfile | null;
  contributorId: string | null;
  issuerDocumentLocked: boolean;
  dpsSeries: string;
  certificate: CertificateDetails | null;
  production: { enabled: boolean; enabledAt: string | null };
}

export interface LocalStatusView {
  settings: SettingsView;
  certificateProblem: CertificateErrorCode | null;
  revocation: RevocationAssessment | null;
  clock: ClockAssessment;
  productionSefinCheckedAt: string | null;
  productionChecklist: ProductionChecklist;
  backup: { lastManualBackupAt: string | null };
  restore: RestoreView | null;
}

export interface EnvironmentChangeView extends LocalStatusView {
  pendingTransmissions: PendingTransmissions | null;
}

export interface RestoreView {
  restoredAt: string;
  backupCreatedAt: string;
  numberingDecision: string | null;
  decidedSeries: string | null;
  decidedAt: string | null;
}

export interface CertificateCheckView {
  certificateProblem: CertificateErrorCode | null;
  sefin: {
    environment: NfseEnvironment;
    accepted: boolean;
    diagnostic: ConnectivityDiagnostic;
  } | null;
  revocation: RevocationAssessment | null;
}

export interface ApiKeyListItem {
  keyId: string;
  permissions: readonly Permission[];
  isOperator: boolean;
  createdAt: string;
  revokedAt: string | null;
}

export interface IssuedApiKey {
  profile: CredentialProfile;
  apiKey: string;
}

export interface RotatedApiKey {
  apiKey: string;
}

export interface EnvironmentChange {
  environment: NfseEnvironment;
  confirmDocument?: string;
}

export interface CertificateUpload {
  pfxBase64: string;
  password: string;
}
