import { Module } from '@nestjs/common';

import { SefinModule } from '@shared/sefin/sefin.module';
import { SettingsModule } from '@shared/settings/settings.module';

import { ConnectivityService } from './application/connectivity.service';
import { CONNECTIVITY_SERVICE } from './domain/connectivity.types';

@Module({
  imports: [SefinModule, SettingsModule],
  providers: [{ provide: CONNECTIVITY_SERVICE, useClass: ConnectivityService }],
  exports: [CONNECTIVITY_SERVICE],
})
export class ConnectivityModule {}
