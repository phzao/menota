import { Module } from '@nestjs/common';

import { SefinModule } from '@shared/sefin/sefin.module';
import { SettingsModule } from '@shared/settings/settings.module';

import { AccessModule } from '../access/access.module';
import { DpsModule } from '../dps/dps.module';
import { IssuanceModule } from '../issuance/issuance.module';
import { IssuerModule } from '../issuer/issuer.module';

import { EventService } from './application/event.service';
import { PendingReconciliationService } from './application/pending-reconciliation.service';
import { EVENT_GATEWAY } from './domain/ports/event.gateway';
import { EVENT_REPOSITORY } from './domain/ports/event.repository';
import { EVENT_PREPARER } from './domain/ports/event-preparer';
import { CancellationEventPreparer } from './infra/cancellation-event.preparer';
import { DrizzleEventRepository } from './infra/drizzle-event.repository';
import { SefinEventGateway } from './infra/sefin-event.gateway';
import { EventController } from './presentation/event.controller';
import { PendingReconciliationController } from './presentation/pending-reconciliation.controller';

@Module({
  imports: [
    AccessModule,
    SefinModule,
    SettingsModule,
    IssuanceModule,
    DpsModule,
    IssuerModule,
  ],
  controllers: [EventController, PendingReconciliationController],
  providers: [
    EventService,
    PendingReconciliationService,
    { provide: EVENT_REPOSITORY, useClass: DrizzleEventRepository },
    { provide: EVENT_GATEWAY, useClass: SefinEventGateway },
    { provide: EVENT_PREPARER, useClass: CancellationEventPreparer },
  ],
})
export class EventsModule {}
