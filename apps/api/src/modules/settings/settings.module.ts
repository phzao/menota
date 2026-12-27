import { Module } from '@nestjs/common';

import { CertificateModule } from '@shared/certificate/certificate.module';
import {
  SECRET_FILE_STORE,
  VolumeSecretFileStore,
} from '@shared/secrets/secret-file.store';
import { SefinModule } from '@shared/sefin/sefin.module';
import { SettingsModule } from '@shared/settings/settings.module';
import { SettingsStoreModule } from '@shared/settings/store/settings-store.module';

import { AccessModule } from '../access/access.module';
import { ConnectivityModule } from '../connectivity/connectivity.module';

import { LocalCredentialsService } from './application/local-credentials.service';
import { LocalSettingsService } from './application/local-settings.service';
import { ProductionService } from './application/production.service';
import { LocalController } from './presentation/local.controller';

@Module({
  imports: [
    AccessModule,
    CertificateModule,
    ConnectivityModule,
    SefinModule,
    SettingsModule,
    SettingsStoreModule,
  ],
  controllers: [LocalController],
  providers: [
    LocalSettingsService,
    ProductionService,
    LocalCredentialsService,
    { provide: SECRET_FILE_STORE, useClass: VolumeSecretFileStore },
  ],
})
export class LocalSettingsModule {}
