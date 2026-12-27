import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { PERMISSION } from '@shared/access/permissions';
import { errorsMappedBy } from '@shared/http/mapped-errors';
import { ZodValidationPipe } from '@shared/http/zod-validation.pipe';

import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';

import { ServiceTemplateService } from '../application/service-template.service';
import {
  ServiceTemplateInput,
  ServiceTemplateView,
} from '../domain/service-template.types';

import {
  serviceTemplateIdSchema,
  ServiceTemplateListRequest,
  serviceTemplateListSchema,
  ServiceTemplateRequest,
  serviceTemplateSchema,
} from './dto/service-template.dto';
import { toHttpError } from './service-template-error.mapper';

function toInput(request: ServiceTemplateRequest): ServiceTemplateInput {
  return {
    ...request,
    nbs: request.nbs ?? null,
    providedAtMunicipalityCode: request.providedAtMunicipalityCode ?? null,
    totalTaxPercentage: request.totalTaxPercentage ?? null,
    totalTaxIndicator: request.totalTaxIndicator ?? null,
  };
}

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Local')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@Controller({ path: 'local/service-templates', version: '1' })
export class ServiceTemplateController {
  constructor(private readonly templates: ServiceTemplateService) {}

  @Get()
  @RequirePermission(PERMISSION.ISSUE)
  list(
    @Query(new ZodValidationPipe(serviceTemplateListSchema))
    query: ServiceTemplateListRequest,
  ): Promise<ServiceTemplateView[]> {
    return mapped(() => this.templates.list(query.includeInactive));
  }

  @Get(':id')
  @RequirePermission(PERMISSION.ISSUE)
  get(
    @Param('id', new ZodValidationPipe(serviceTemplateIdSchema)) id: string,
  ): Promise<ServiceTemplateView> {
    return mapped(() => this.templates.get(id));
  }

  @Post()
  @RequirePermission(PERMISSION.CONFIGURE_COMPANY)
  create(
    @Body(new ZodValidationPipe(serviceTemplateSchema))
    body: ServiceTemplateRequest,
  ): Promise<ServiceTemplateView> {
    return mapped(() => this.templates.create(toInput(body)));
  }

  @Put(':id')
  @RequirePermission(PERMISSION.CONFIGURE_COMPANY)
  update(
    @Param('id', new ZodValidationPipe(serviceTemplateIdSchema)) id: string,
    @Body(new ZodValidationPipe(serviceTemplateSchema))
    body: ServiceTemplateRequest,
  ): Promise<ServiceTemplateView> {
    return mapped(() => this.templates.update(id, toInput(body)));
  }

  @Delete(':id')
  @RequirePermission(PERMISSION.CONFIGURE_COMPANY)
  deactivate(
    @Param('id', new ZodValidationPipe(serviceTemplateIdSchema)) id: string,
  ): Promise<ServiceTemplateView> {
    return mapped(() => this.templates.deactivate(id));
  }
}
