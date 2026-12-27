import { Module } from '@nestjs/common';

import { CertificateModule } from '../certificate/certificate.module';
import { providerByMode } from '../runtime/provider-by-mode';
import { SefinModule } from '../sefin/sefin.module';

import {
  DatabaseNfseConfiguration,
  EnvNfseConfiguration,
  NFSE_CONFIGURATION_SOURCE,
  NfseConfigurationSource,
} from './nfse-configuration.source';
import { NFSE_SETTINGS } from './nfse-settings.port';
import { NfseSettingsService } from './nfse-settings.service';
import { SettingsStoreModule } from './store/settings-store.module';

@Module({
  imports: [CertificateModule, SefinModule, SettingsStoreModule],
  providers: [
    ...providerByMode<NfseConfigurationSource>(
      NFSE_CONFIGURATION_SOURCE,
      EnvNfseConfiguration,
      DatabaseNfseConfiguration,
    ),
    { provide: NFSE_SETTINGS, useClass: NfseSettingsService },
  ],
  exports: [NFSE_SETTINGS, SettingsStoreModule],
})
export class SettingsModule {}
