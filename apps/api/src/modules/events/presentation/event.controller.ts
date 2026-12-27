import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { PERMISSION } from '@shared/access/permissions';
import { errorsMappedBy } from '@shared/http/mapped-errors';
import { ZodValidationPipe } from '@shared/http/zod-validation.pipe';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { CurrentApiKey } from '@modules/access/presentation/current-api-key.decorator';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';
import {
  EventDiscardRequest,
  eventDiscardSchema,
  idempotencyKeySchema,
  operationIdSchema,
} from '@modules/issuance/presentation/dto/issuance.dto';
import { IdempotencyKeyHeader } from '@modules/issuance/presentation/idempotency-key.decorator';

import { EventService } from '../application/event.service';
import {
  CancelInput,
  cancelInputSchema,
  EventView,
} from '../domain/events.types';

import { toHttpError } from './event-error.mapper';

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Fiscal Events')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@RequirePermission(PERMISSION.CANCEL)
@Controller({ path: 'events', version: '1' })
export class EventController {
  constructor(private readonly service: EventService) {}

  @Post('operations/:id/sync-cancellation')
  @HttpCode(HttpStatus.OK)
  syncCancellation(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) operationId: string,
  ): Promise<EventView> {
    return mapped(() => this.service.syncCancellation(operationId, identity));
  }

  @Post('operations/:id/cancel')
  cancel(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) operationId: string,
    @Body(new ZodValidationPipe(cancelInputSchema)) input: CancelInput,
    @IdempotencyKeyHeader(new ZodValidationPipe(idempotencyKeySchema))
    idempotencyKey: string,
  ): Promise<EventView> {
    return mapped(() =>
      this.service.cancel({
        operationId,
        identity,
        input,
        idempotencyKey,
      }),
    );
  }

  @Get(':id')
  get(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<EventView> {
    return mapped(() => this.service.get(id, identity));
  }

  @Post(':id/reconcile')
  @HttpCode(HttpStatus.OK)
  reconcile(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<EventView> {
    return mapped(() => this.service.reconcile(id, identity));
  }

  @Post(':id/discard')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  discard(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(eventDiscardSchema)) body: EventDiscardRequest,
  ): Promise<EventView> {
    return mapped(() =>
      this.service.discard({
        id,
        identity,
        evidence: body?.evidence ?? null,
      }),
    );
  }

  @Post(':id/transmit-with-current-certificate')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  transmitWithCurrentCertificate(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<EventView> {
    return mapped(() =>
      this.service.transmitWithCurrentCertificate(id, identity),
    );
  }
}
