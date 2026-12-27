import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import {
  PANEL_CREDENTIAL_STORE,
  PanelCredentialStore,
} from '../domain/ports/panel-credential.store';

import { ApiKeyService } from './api-key.service';

@Injectable()
export class PanelCredentialService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PanelCredentialService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PANEL_CREDENTIAL_STORE)
    private readonly store: PanelCredentialStore,
    private readonly apiKeys: ApiKeyService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.local) return;
    await this.ensure();
  }

  async ensure(): Promise<void> {
    const stored = await this.store.read();
    if (stored && (await this.apiKeys.isPanelKey(stored))) return;

    await this.rotate();
  }

  async rotate(): Promise<void> {
    await this.store.write(await this.apiKeys.issuePanelKey());
    this.logger.log('Panel credential written to the panel volume');
  }
}
