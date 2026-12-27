import { Module } from '@nestjs/common';

import { CertificateModule } from '@shared/certificate/certificate.module';
import {
  PROCESS_RESTARTER,
  SignalProcessRestarter,
} from '@shared/runtime/process-restarter';
import {
  SECRET_FILE_STORE,
  VolumeSecretFileStore,
} from '@shared/secrets/secret-file.store';
import { SettingsStoreModule } from '@shared/settings/store/settings-store.module';

import { AccessModule } from '../access/access.module';

import { ManualBackupService } from './application/manual-backup.service';
import { NumberingService } from './application/numbering.service';
import { RestoreService } from './application/restore.service';
import { DATABASE_TOOLS } from './domain/ports/database-tools';
import { PostgresDatabaseTools } from './infra/postgres-database-tools';
import { BackupController } from './presentation/backup.controller';

@Module({
  imports: [AccessModule, CertificateModule, SettingsStoreModule],
  controllers: [BackupController],
  providers: [
    ManualBackupService,
    RestoreService,
    NumberingService,
    { provide: DATABASE_TOOLS, useClass: PostgresDatabaseTools },
    { provide: SECRET_FILE_STORE, useClass: VolumeSecretFileStore },
    { provide: PROCESS_RESTARTER, useClass: SignalProcessRestarter },
  ],
})
export class BackupModule {}
