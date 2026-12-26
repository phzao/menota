import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { PERMISSION } from '@shared/access/permissions';
import { errorsMappedBy } from '@shared/http/mapped-errors';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { CurrentApiKey } from '@modules/access/presentation/current-api-key.decorator';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';

import {
  PendingReconciliationResult,
  PendingReconciliationService,
} from '../application/pending-reconciliation.service';

import { toHttpError } from './event-error.mapper';

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Operations')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@RequirePermission(PERMISSION.ISSUE)
@Controller({ path: 'operations', version: '1' })
export class PendingReconciliationController {
  constructor(private readonly pending: PendingReconciliationService) {}

  @Post('reconcile-pending')
  @HttpCode(HttpStatus.OK)
  reconcilePending(
    @CurrentApiKey() identity: KeyIdentity,
  ): Promise<PendingReconciliationResult> {
    return mapped(() => this.pending.reconcilePending(identity));
  }
}
