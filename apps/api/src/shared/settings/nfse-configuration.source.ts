import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, AppConfig, NfseEnvironment } from '@config/app-config';

import { schemaPathForEnvironment } from '@modules/dps/domain/layout';
import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import { NfseConfiguration } from './nfse-settings.port';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
  StoredSettings,
} from './store/settings.repository';

export const NFSE_CONFIGURATION_SOURCE = 'NFSE_CONFIGURATION_SOURCE';

const PRODUCTION_ENVIRONMENT: NfseEnvironment = 'production';

export interface ConfigurationReading {
  configuration: NfseConfiguration;
  issuer: IssuerProfile | null;
  // Absent in server mode, where the process configuration never changes.
  stored?: StoredSettings;
}

export interface NfseConfigurationSource {
  read(): Promise<ConfigurationReading>;
  configuration(): Promise<NfseConfiguration>;
}

@Injectable()
export class EnvNfseConfiguration implements NfseConfigurationSource {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async read(): Promise<ConfigurationReading> {
    return {
      configuration: await this.configuration(),
      issuer: this.config.nfse.issuer,
    };
  }

  async configuration(): Promise<NfseConfiguration> {
    const { environment, productionIssuanceEnabled, dpsSchemaPath } =
      this.config.nfse;
    return {
      environment,
      productionIssuanceEnabled,
      dpsSchemaPath,
      dpsSeries: null,
      configurationRevision: null,
    };
  }
}

@Injectable()
export class DatabaseNfseConfiguration implements NfseConfigurationSource {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
  ) {}

  async read(): Promise<ConfigurationReading> {
    const stored = await this.settings.read();
    return {
      configuration: this.configurationOf(stored),
      issuer: stored.issuer,
      stored,
    };
  }

  async configuration(): Promise<NfseConfiguration> {
    return this.configurationOf(await this.settings.read());
  }

  private configurationOf(stored: StoredSettings): NfseConfiguration {
    const schemasDirectory = this.config.local?.schemasDirectory;
    return {
      environment: stored.environment,
      productionIssuanceEnabled:
        stored.environment === PRODUCTION_ENVIRONMENT &&
        stored.productionEnabledAt !== null,
      dpsSchemaPath: schemasDirectory
        ? schemaPathForEnvironment(schemasDirectory, stored.environment)
        : null,
      dpsSeries: stored.dpsSeries,
      configurationRevision: stored.configurationRevision,
    };
  }
}
