import { Module } from '@nestjs/common';

import { providerByMode } from '@shared/runtime/provider-by-mode';

import {
  CURRENT_ISSUER,
  CurrentIssuer,
  DatabaseCurrentIssuer,
  EnvCurrentIssuer,
} from './current-issuer';
import { DrizzleRestoreRepository } from './drizzle-restore.repository';
import { DrizzleSettingsRepository } from './drizzle-settings.repository';
import { RESTORE_REPOSITORY } from './restore.repository';
import { RestoreGate } from './restore-gate';
import { SETTINGS_REPOSITORY } from './settings.repository';
import { SettingsLock } from './settings-lock';

@Module({
  providers: [
    RestoreGate,
    SettingsLock,
    { provide: SETTINGS_REPOSITORY, useClass: DrizzleSettingsRepository },
    { provide: RESTORE_REPOSITORY, useClass: DrizzleRestoreRepository },
    ...providerByMode<CurrentIssuer>(
      CURRENT_ISSUER,
      EnvCurrentIssuer,
      DatabaseCurrentIssuer,
    ),
  ],
  exports: [
    SETTINGS_REPOSITORY,
    RESTORE_REPOSITORY,
    CURRENT_ISSUER,
    RestoreGate,
    SettingsLock,
  ],
})
export class SettingsStoreModule {}
