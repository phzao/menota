import { Module } from '@nestjs/common';

import { SettingsStoreModule } from '@shared/settings/store/settings-store.module';

import { AccessModule } from '../access/access.module';

import { ServiceTemplateService } from './application/service-template.service';
import { SERVICE_TEMPLATE_REPOSITORY } from './domain/ports/service-template.repository';
import { DrizzleServiceTemplateRepository } from './infra/drizzle-service-template.repository';
import { ServiceTemplateController } from './presentation/service-template.controller';

@Module({
  imports: [AccessModule, SettingsStoreModule],
  controllers: [ServiceTemplateController],
  providers: [
    ServiceTemplateService,
    {
      provide: SERVICE_TEMPLATE_REPOSITORY,
      useClass: DrizzleServiceTemplateRepository,
    },
  ],
  exports: [SERVICE_TEMPLATE_REPOSITORY],
})
export class ServiceTemplatesModule {}
