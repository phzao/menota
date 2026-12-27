import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';

import { PERMISSION } from '@shared/access/permissions';
import { BACKUP_CONTENT_TYPE } from '@shared/http/backup-upload';
import { errorsMappedBy } from '@shared/http/mapped-errors';
import { ZodValidationPipe } from '@shared/http/zod-validation.pipe';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { CurrentApiKey } from '@modules/access/presentation/current-api-key.decorator';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';

import { ManualBackupService } from '../application/manual-backup.service';
import { NumberingService } from '../application/numbering.service';
import { RestoreService } from '../application/restore.service';
import { RestoreSummary } from '../domain/backup.types';

import { toHttpError } from './backup-error.mapper';
import {
  BackupExportRequest,
  backupExportSchema,
  backupPasswordHeaderSchema,
  NumberingDecisionRequest,
  numberingSchema,
} from './dto/backup.dto';

const PASSWORD_HEADER = 'x-backup-password';
const PASSWORD_PIPE = new ZodValidationPipe(backupPasswordHeaderSchema);
const PRIVATE_DOWNLOAD_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Local')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@Controller({ path: 'local', version: '1' })
export class BackupController {
  constructor(
    private readonly backups: ManualBackupService,
    private readonly restores: RestoreService,
    private readonly numbering: NumberingService,
  ) {}

  @Post('backups')
  @RequirePermission(PERMISSION.BACKUP_RESTORE)
  @HttpCode(HttpStatus.OK)
  async export(
    @CurrentApiKey() identity: KeyIdentity,
    @Body(new ZodValidationPipe(backupExportSchema)) body: BackupExportRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const backup = await mapped(() =>
      this.backups.export(identity, body.password),
    );
    await reply
      .headers(PRIVATE_DOWNLOAD_HEADERS)
      .header(
        'Content-Disposition',
        `attachment; filename="${backup.fileName}"`,
      )
      .type(BACKUP_CONTENT_TYPE)
      .send(backup.data);
  }

  @Post('restore')
  @RequirePermission(PERMISSION.BACKUP_RESTORE)
  @HttpCode(HttpStatus.OK)
  restore(
    @CurrentApiKey() identity: KeyIdentity,
    @Headers(PASSWORD_HEADER) passwordHeader: string | undefined,
    @Body() body: unknown,
  ): Promise<RestoreSummary> {
    const password = PASSWORD_PIPE.transform(passwordHeader);
    return mapped(() =>
      this.restores.restore(
        identity,
        Buffer.isBuffer(body) ? body : Buffer.alloc(0),
        password,
      ),
    );
  }

  @Put('series')
  @RequirePermission(PERMISSION.ENABLE_PRODUCTION)
  @HttpCode(HttpStatus.NO_CONTENT)
  decideNumbering(
    @CurrentApiKey() identity: KeyIdentity,
    @Body(new ZodValidationPipe(numberingSchema))
    body: NumberingDecisionRequest,
  ): Promise<void> {
    return mapped(() =>
      this.numbering.decide(identity, {
        decision: body.decision,
        series: body.series,
        confirmed: body.confirm,
      }),
    );
  }
}
