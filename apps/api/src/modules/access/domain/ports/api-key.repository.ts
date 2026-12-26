import type {
  ApiKeyRecord,
  ApiKeySummary,
  IntegrationSecretRotation,
  NewApiKey,
  SecretRotation,
} from '../access.types';

export const API_KEY_REPOSITORY = 'API_KEY_REPOSITORY';

export interface ApiKeyRepository {
  findByKeyId(keyId: string): Promise<ApiKeyRecord | null>;
  findPanelKey(): Promise<ApiKeyRecord | null>;
  activeSecretVersions(): Promise<string[]>;
  add(key: NewApiKey): Promise<void>;
  rotateSecret(rotation: SecretRotation): Promise<void>;
  rotateIntegrationSecret(
    rotation: IntegrationSecretRotation,
  ): Promise<boolean>;
  revoke(keyId: string): Promise<boolean>;
  listIntegrationKeys(contributorId: string): Promise<ApiKeySummary[]>;
}
