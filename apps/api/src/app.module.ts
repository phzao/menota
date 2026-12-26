import { DynamicModule, Module } from '@nestjs/common';

import { AppConfig } from './config/app-config';
import { ConfigModule } from './config/config.module';
import { AccessModule } from './modules/access/access.module';
import { BackupModule } from './modules/backup/backup.module';
import { CertificateStatusModule } from './modules/certificate/certificate.module';
import { ConnectivityModule } from './modules/connectivity/connectivity.module';
import { DanfseModule } from './modules/danfse/danfse.module';
import { DpsModule } from './modules/dps/dps.module';
import { EventsModule } from './modules/events/events.module';
import { HealthModule } from './modules/health/health.module';
import { IssuanceModule } from './modules/issuance/issuance.module';
import { LocalSettingsModule } from './modules/settings/settings.module';
import { DatabaseModule } from './shared/db/database.module';
import { AppLoggerModule } from './shared/logger/logger.module';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        AppLoggerModule,
        DatabaseModule,
        HealthModule,
        AccessModule,
        ConnectivityModule,
        CertificateStatusModule,
        DpsModule,
        DanfseModule,
        IssuanceModule,
        EventsModule,
        LocalSettingsModule,
        BackupModule,
      ],
    };
  }
}
