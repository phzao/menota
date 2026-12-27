import { Module } from '@nestjs/common';

import { SettingsStoreModule } from '@shared/settings/store/settings-store.module';

import { ApiKeyService } from './application/api-key.service';
import { PanelCredentialService } from './application/panel-credential.service';
import { API_KEY_REPOSITORY } from './domain/ports/api-key.repository';
import { CONTRIBUTOR_REPOSITORY } from './domain/ports/contributor.repository';
import { PANEL_CREDENTIAL_STORE } from './domain/ports/panel-credential.store';
import { DrizzleApiKeyRepository } from './infra/drizzle-api-key.repository';
import { DrizzleContributorRepository } from './infra/drizzle-contributor.repository';
import { FilePanelCredentialStore } from './infra/file-panel-credential.store';
import { ApiKeyGuard } from './presentation/api-key.guard';

@Module({
  imports: [SettingsStoreModule],
  providers: [
    ApiKeyService,
    ApiKeyGuard,
    PanelCredentialService,
    { provide: API_KEY_REPOSITORY, useClass: DrizzleApiKeyRepository },
    { provide: CONTRIBUTOR_REPOSITORY, useClass: DrizzleContributorRepository },
    { provide: PANEL_CREDENTIAL_STORE, useClass: FilePanelCredentialStore },
  ],
  exports: [
    ApiKeyService,
    ApiKeyGuard,
    PanelCredentialService,
    CONTRIBUTOR_REPOSITORY,
  ],
})
export class AccessModule {}
