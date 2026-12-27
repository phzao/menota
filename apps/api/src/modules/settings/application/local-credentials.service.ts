import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '@shared/settings/store/current-issuer';

import { ApiKeyService } from '@modules/access/application/api-key.service';
import { PanelCredentialService } from '@modules/access/application/panel-credential.service';
import { CredentialProfile } from '@modules/access/domain/access.types';
import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '@modules/access/domain/ports/contributor.repository';

import {
  ApiKeyListItem,
  IssuedApiKey,
  RotatedApiKey,
  SETTINGS_MANAGEMENT_ERROR,
  SettingsManagementError,
} from '../domain/settings.types';
import { assertLocalMode } from '../domain/settings-rules';

@Injectable()
export class LocalCredentialsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CURRENT_ISSUER) private readonly issuer: CurrentIssuer,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
    private readonly apiKeys: ApiKeyService,
    private readonly panel: PanelCredentialService,
  ) {}

  async list(): Promise<ApiKeyListItem[]> {
    assertLocalMode(this.config.mode);
    const contributorId = await this.issuerContributorId();
    const keys = await this.apiKeys.listIntegrationKeys(contributorId);
    return keys.map((key) => ({
      keyId: key.keyId,
      permissions: key.permissions,
      isOperator: key.isOperator,
      createdAt: key.createdAt.toISOString(),
      revokedAt: key.revokedAt?.toISOString() ?? null,
    }));
  }

  async create(profile: CredentialProfile): Promise<IssuedApiKey> {
    assertLocalMode(this.config.mode);
    const issuer = await this.issuer.current();
    if (!issuer) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.ISSUER_NOT_CONFIGURED,
      );
    }
    const provisioned = await this.apiKeys.provision({
      document: issuer.document.value,
      profile,
    });
    return { profile, apiKey: provisioned.apiKey };
  }

  async rotate(keyId: string): Promise<RotatedApiKey> {
    assertLocalMode(this.config.mode);
    const apiKey = await this.apiKeys.rotateIntegrationKey(keyId);
    if (!apiKey) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.API_KEY_NOT_FOUND,
      );
    }
    return { apiKey };
  }

  async revoke(keyId: string): Promise<void> {
    assertLocalMode(this.config.mode);
    if (!(await this.apiKeys.revokeIntegrationKey(keyId))) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.API_KEY_NOT_FOUND,
      );
    }
  }

  async rotatePanelCredential(): Promise<void> {
    assertLocalMode(this.config.mode);
    await this.panel.rotate();
  }

  private async issuerContributorId(): Promise<string> {
    const issuer = await this.issuer.current();
    const contributor = issuer
      ? await this.contributors.findByDocument(issuer.document)
      : null;
    if (!contributor) {
      throw new SettingsManagementError(
        SETTINGS_MANAGEMENT_ERROR.ISSUER_NOT_CONFIGURED,
      );
    }
    return contributor.id;
  }
}
