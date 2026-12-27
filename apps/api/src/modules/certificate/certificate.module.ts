import { Module } from '@nestjs/common';

import { CertificateModule } from '@shared/certificate/certificate.module';
import { SettingsModule } from '@shared/settings/settings.module';

import { AccessModule } from '../access/access.module';
import { ConnectivityModule } from '../connectivity/connectivity.module';

import { CertificateStatusService } from './application/certificate-status.service';
import { AUTHORIZED_ISSUANCE_READER } from './domain/ports/authorized-issuance.reader';
import { DrizzleAuthorizedIssuanceReader } from './infra/drizzle-authorized-issuance.reader';
import { CertificateController } from './presentation/certificate.controller';

@Module({
  imports: [
    AccessModule,
    CertificateModule,
    ConnectivityModule,
    SettingsModule,
  ],
  controllers: [CertificateController],
  providers: [
    CertificateStatusService,
    {
      provide: AUTHORIZED_ISSUANCE_READER,
      useClass: DrizzleAuthorizedIssuanceReader,
    },
  ],
})
export class CertificateStatusModule {}
