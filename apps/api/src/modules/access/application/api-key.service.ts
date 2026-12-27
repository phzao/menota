import { randomBytes, randomUUID } from 'node:crypto';

import { Inject, Injectable, OnModuleInit } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';
import { ConfigurationError } from '@config/configuration.error';

import {
  ALL_PERMISSIONS,
  API_KEY_KIND,
  ApiKeyKind,
  INTEGRATION_PERMISSIONS,
  PANEL_PERMISSIONS,
  Permission,
} from '@shared/access/permissions';
import {
  FederalDocument,
  FederalDocumentError,
  parseFederalDocument,
} from '@shared/fiscal/federal-document';
import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '@shared/settings/store/current-issuer';

import {
  ACCESS_ERROR,
  AccessError,
  ApiKeyRecord,
  ApiKeySummary,
  CREDENTIAL_PROFILE,
  CredentialProfile,
  KeyIdentity,
  ProvisionedCredential,
} from '../domain/access.types';
import {
  API_KEY_SECRET_BYTES,
  computeSecretMac,
  formatApiKey,
  parseApiKey,
  secretMacMatches,
} from '../domain/api-key-format';
import {
  API_KEY_REPOSITORY,
  ApiKeyRepository,
} from '../domain/ports/api-key.repository';
import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '../domain/ports/contributor.repository';

export { CREDENTIAL_PROFILE };
export type { CredentialProfile };

interface SignedSecret {
  secret: string;
  secretMac: string;
  secretVersion: string;
}

function profileAccess(profile: CredentialProfile): {
  permissions: readonly Permission[];
  isOperator: boolean;
} {
  switch (profile) {
    case CREDENTIAL_PROFILE.ADMIN:
      return { permissions: ALL_PERMISSIONS, isOperator: true };
    case CREDENTIAL_PROFILE.OPERATOR:
      return { permissions: INTEGRATION_PERMISSIONS, isOperator: true };
    case CREDENTIAL_PROFILE.INTEGRATION:
      return { permissions: INTEGRATION_PERMISSIONS, isOperator: false };
  }
}

function requestedDocument(raw: string): FederalDocument {
  try {
    return parseFederalDocument(raw);
  } catch (error) {
    if (error instanceof FederalDocumentError) {
      throw new AccessError(ACCESS_ERROR.INVALID_DOCUMENT);
    }
    throw error;
  }
}

@Injectable()
export class ApiKeyService implements OnModuleInit {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(API_KEY_REPOSITORY) private readonly keys: ApiKeyRepository,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
    @Inject(CURRENT_ISSUER) private readonly issuer: CurrentIssuer,
  ) {}

  async onModuleInit(): Promise<void> {
    const required = await this.keys.activeSecretVersions();
    const missing = required.filter(
      (version) => !this.config.apiKeys.secrets[version],
    );

    if (missing.length > 0) {
      throw new ConfigurationError(
        `NFSE_API_KEY_SECRETS is missing versions used by active keys: ${missing.join(', ')}`,
      );
    }
  }

  async authenticate(raw: string | undefined): Promise<KeyIdentity> {
    const record = await this.verify(raw);
    return {
      id: record.id,
      contributorIds:
        record.kind === API_KEY_KIND.PANEL
          ? await this.panelContributorIds()
          : record.contributorIds,
      permissions: record.permissions,
    };
  }

  async isPanelKey(raw: string): Promise<boolean> {
    try {
      return (await this.verify(raw)).kind === API_KEY_KIND.PANEL;
    } catch (error) {
      if (error instanceof AccessError) return false;
      throw error;
    }
  }

  async issuePanelKey(): Promise<string> {
    const existing = await this.keys.findPanelKey();
    if (!existing) {
      return this.create({
        kind: API_KEY_KIND.PANEL,
        contributorIds: [],
        permissions: PANEL_PERMISSIONS,
        isOperator: false,
      });
    }

    const signed = this.signNewSecret();
    await this.keys.rotateSecret({
      id: existing.id,
      secretMac: signed.secretMac,
      secretVersion: signed.secretVersion,
    });
    return formatApiKey({ keyId: existing.keyId, secret: signed.secret });
  }

  async provision(input: {
    document: string;
    profile: CredentialProfile;
  }): Promise<ProvisionedCredential> {
    const contributor = await this.contributors.upsertByDocument(
      requestedDocument(input.document),
    );
    const apiKey = await this.create({
      kind: API_KEY_KIND.INTEGRATION,
      contributorIds: [contributor.id],
      ...profileAccess(input.profile),
    });

    return { contributorId: contributor.id, apiKey };
  }

  async rotateIntegrationKey(keyId: string): Promise<string | null> {
    const signed = this.signNewSecret();
    const rotated = await this.keys.rotateIntegrationSecret({
      keyId,
      secretMac: signed.secretMac,
      secretVersion: signed.secretVersion,
    });
    return rotated ? formatApiKey({ keyId, secret: signed.secret }) : null;
  }

  async revoke(keyId: string): Promise<boolean> {
    return this.keys.revoke(keyId);
  }

  async revokeIntegrationKey(keyId: string): Promise<boolean> {
    const record = await this.keys.findByKeyId(keyId);
    if (!record || record.kind !== API_KEY_KIND.INTEGRATION) return false;
    return this.keys.revoke(keyId);
  }

  listIntegrationKeys(contributorId: string): Promise<ApiKeySummary[]> {
    return this.keys.listIntegrationKeys(contributorId);
  }

  private async verify(raw: string | undefined): Promise<ApiKeyRecord> {
    const parsed = raw ? parseApiKey(raw) : null;
    if (!parsed) throw new AccessError(ACCESS_ERROR.INVALID_API_KEY);

    const record = await this.keys.findByKeyId(parsed.keyId);
    if (!record || record.revokedAt) {
      throw new AccessError(ACCESS_ERROR.INVALID_API_KEY);
    }

    const serverSecret = this.config.apiKeys.secrets[record.secretVersion];
    if (!serverSecret) {
      throw new AccessError(ACCESS_ERROR.AUTHENTICATION_UNAVAILABLE);
    }

    const candidate = computeSecretMac(parsed.secret, serverSecret);
    if (!secretMacMatches(candidate, record.secretMac)) {
      throw new AccessError(ACCESS_ERROR.INVALID_API_KEY);
    }
    return record;
  }

  private async panelContributorIds(): Promise<string[]> {
    const issuer = await this.issuer.current();
    if (!issuer) return [];
    const contributor = await this.contributors.findByDocument(issuer.document);
    return contributor ? [contributor.id] : [];
  }

  private signNewSecret(): SignedSecret {
    const secretVersion = this.config.apiKeys.activeVersion;
    const serverSecret = this.config.apiKeys.secrets[secretVersion];
    if (!serverSecret) {
      throw new AccessError(ACCESS_ERROR.AUTHENTICATION_UNAVAILABLE);
    }

    const secret = randomBytes(API_KEY_SECRET_BYTES).toString('hex');
    return {
      secret,
      secretMac: computeSecretMac(secret, serverSecret),
      secretVersion,
    };
  }

  private async create(input: {
    kind: ApiKeyKind;
    contributorIds: string[];
    permissions: readonly Permission[];
    isOperator: boolean;
  }): Promise<string> {
    const keyId = randomUUID();
    const signed = this.signNewSecret();

    await this.keys.add({
      keyId,
      secretMac: signed.secretMac,
      secretVersion: signed.secretVersion,
      kind: input.kind,
      contributorIds: input.contributorIds,
      permissions: input.permissions,
      isOperator: input.isOperator,
    });

    return formatApiKey({ keyId, secret: signed.secret });
  }
}
