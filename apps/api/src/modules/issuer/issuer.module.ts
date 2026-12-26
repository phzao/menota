import { Module } from '@nestjs/common';

import { SettingsStoreModule } from '@shared/settings/store/settings-store.module';

import { AccessModule } from '../access/access.module';

import { ISSUER_PROFILE_PROVIDER } from './domain/ports/issuer-profile.provider';
import { ConfiguredIssuerProfileProvider } from './infra/configured-issuer-profile.provider';

@Module({
  imports: [AccessModule, SettingsStoreModule],
  providers: [
    {
      provide: ISSUER_PROFILE_PROVIDER,
      useClass: ConfiguredIssuerProfileProvider,
    },
  ],
  exports: [ISSUER_PROFILE_PROVIDER],
})
export class IssuerModule {}
