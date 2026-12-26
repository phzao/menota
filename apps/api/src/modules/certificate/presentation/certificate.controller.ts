import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { PERMISSION } from '@shared/access/permissions';
import { RevocationAssessment } from '@shared/certificate/revocation';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { CurrentApiKey } from '@modules/access/presentation/current-api-key.decorator';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';

import { CertificateStatusService } from '../application/certificate-status.service';
import {
  CertificateStatusView,
  SefinCheckView,
} from '../domain/certificate-status';

@ApiTags('Certificate')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@RequirePermission(PERMISSION.MANAGE_CERTIFICATE)
@Controller({ path: 'certificate', version: '1' })
export class CertificateController {
  constructor(private readonly service: CertificateStatusService) {}

  @Get()
  status(
    @CurrentApiKey() identity: KeyIdentity,
  ): Promise<CertificateStatusView> {
    return this.service.status(identity);
  }

  @Post('sefin-check')
  @HttpCode(HttpStatus.OK)
  checkSefin(): Promise<SefinCheckView> {
    return this.service.checkSefin();
  }

  @Post('revocation-check')
  @HttpCode(HttpStatus.OK)
  checkRevocation(): Promise<RevocationAssessment | null> {
    return this.service.checkRevocation();
  }
}
