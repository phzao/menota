import type { ApiKeyKind, Permission } from '@shared/access/permissions';
import { DomainError } from '@shared/errors/domain-error';
import type { FederalDocument } from '@shared/fiscal/federal-document';

export interface KeyIdentity {
  id: string;
  contributorIds: string[];
  permissions: readonly Permission[];
}

export interface ApiKeyRecord {
  id: string;
  keyId: string;
  secretMac: string;
  secretVersion: string;
  kind: ApiKeyKind;
  contributorIds: string[];
  permissions: readonly Permission[];
  isOperator: boolean;
  revokedAt: Date | null;
}

export const CREDENTIAL_PROFILE = {
  INTEGRATION: 'integration',
  OPERATOR: 'operator',
  ADMIN: 'admin',
} as const;

export type CredentialProfile =
  (typeof CREDENTIAL_PROFILE)[keyof typeof CREDENTIAL_PROFILE];

export const CREDENTIAL_PROFILES = Object.values(CREDENTIAL_PROFILE);

export interface ApiKeySummary {
  keyId: string;
  permissions: readonly Permission[];
  isOperator: boolean;
  createdAt: Date;
  revokedAt: Date | null;
}

export interface NewApiKey {
  keyId: string;
  secretMac: string;
  secretVersion: string;
  kind: ApiKeyKind;
  contributorIds: string[];
  permissions: readonly Permission[];
  isOperator: boolean;
}

export interface SecretRotation {
  id: string;
  secretMac: string;
  secretVersion: string;
}

export interface IntegrationSecretRotation {
  keyId: string;
  secretMac: string;
  secretVersion: string;
}

export interface Contributor {
  id: string;
  document: FederalDocument;
}

export interface ProvisionedCredential {
  contributorId: string;
  apiKey: string;
}

export const ACCESS_ERROR = {
  INVALID_API_KEY: 'invalid_api_key',
  AUTHENTICATION_UNAVAILABLE: 'authentication_unavailable',
  INVALID_DOCUMENT: 'invalid_document',
  MISSING_PERMISSION: 'missing_permission',
} as const;

export type AccessErrorCode = (typeof ACCESS_ERROR)[keyof typeof ACCESS_ERROR];

export class AccessError extends DomainError<AccessErrorCode> {
  constructor(code: AccessErrorCode) {
    super(code);
  }
}
