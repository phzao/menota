import { Module } from '@nestjs/common';

import { SefinModule } from '@shared/sefin/sefin.module';
import { SettingsModule } from '@shared/settings/settings.module';

import { AccessModule } from '../access/access.module';
import { DanfseModule } from '../danfse/danfse.module';
import { DpsModule } from '../dps/dps.module';
import { IssuerModule } from '../issuer/issuer.module';
import { ServiceTemplatesModule } from '../service-templates/service-templates.module';

import { CertificateChangeService } from './application/certificate-change.service';
import { IssuanceRequestResolver } from './application/issuance-request.resolver';
import { IssueOperationService } from './application/issue-operation.service';
import { OperationAccessService } from './application/operation-access.service';
import { OperationQueryService } from './application/operation-query.service';
import { OperationSituationService } from './application/operation-situation.service';
import { OperationSubmitter } from './application/operation-submitter.service';
import { ReconcileOperationService } from './application/reconcile-operation.service';
import { RequestIssuanceService } from './application/request-issuance.service';
import { ResolveOperationService } from './application/resolve-operation.service';
import { ReviewRejectionService } from './application/review-rejection.service';
import { ISSUANCE_REPOSITORY } from './domain/ports/issuance.repository';
import { NFSE_GATEWAY } from './domain/ports/nfse.gateway';
import { OPERATION_ACCESS } from './domain/ports/operation-access';
import { PENDING_OPERATIONS } from './domain/ports/pending-operations';
import { DrizzleIssuanceRepository } from './infra/drizzle-issuance.repository';
import { SefinNfseGateway } from './infra/sefin-nfse.gateway';
import { IssuanceController } from './presentation/issuance.controller';

@Module({
  imports: [
    AccessModule,
    DanfseModule,
    DpsModule,
    IssuerModule,
    SefinModule,
    SettingsModule,
    ServiceTemplatesModule,
  ],
  controllers: [IssuanceController],
  providers: [
    OperationAccessService,
    OperationSubmitter,
    IssueOperationService,
    IssuanceRequestResolver,
    RequestIssuanceService,
    OperationQueryService,
    ReconcileOperationService,
    ResolveOperationService,
    ReviewRejectionService,
    OperationSituationService,
    CertificateChangeService,
    { provide: OPERATION_ACCESS, useExisting: OperationAccessService },
    { provide: PENDING_OPERATIONS, useExisting: ReconcileOperationService },
    { provide: ISSUANCE_REPOSITORY, useClass: DrizzleIssuanceRepository },
    { provide: NFSE_GATEWAY, useClass: SefinNfseGateway },
  ],
  exports: [OPERATION_ACCESS, PENDING_OPERATIONS],
})
export class IssuanceModule {}
