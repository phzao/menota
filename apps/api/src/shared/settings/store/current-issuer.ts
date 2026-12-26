import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import { SETTINGS_REPOSITORY, SettingsRepository } from './settings.repository';

export const CURRENT_ISSUER = 'CURRENT_ISSUER';

export interface CurrentIssuer {
  current(): Promise<IssuerProfile | null>;
}

@Injectable()
export class EnvCurrentIssuer implements CurrentIssuer {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async current(): Promise<IssuerProfile | null> {
    return this.config.nfse.issuer;
  }
}

@Injectable()
export class DatabaseCurrentIssuer implements CurrentIssuer {
  constructor(
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
  ) {}

  async current(): Promise<IssuerProfile | null> {
    return (await this.settings.read()).issuer;
  }
}
