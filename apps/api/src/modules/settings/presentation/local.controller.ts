import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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

import { LocalCredentialsService } from '../application/local-credentials.service';
import { LocalSettingsService } from '../application/local-settings.service';
import { ProductionService } from '../application/production.service';
import {
  ApiKeyListItem,
  CertificateCheckView,
  EnvironmentChangeView,
  IssuedApiKey,
  LocalStatusView,
  RotatedApiKey,
} from '../domain/settings.types';

import {
  ApiKeyCreationRequest,
  apiKeyCreationSchema,
  CertificateCheckRequest,
  certificateCheckSchema,
  CertificateUploadRequest,
  certificateUploadSchema,
  CompanyRequest,
  companySchema,
  EnvironmentChangeRequest,
  environmentChangeSchema,
  keyIdSchema,
} from './dto/settings.dto';
import { toHttpError } from './settings-error.mapper';

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Local')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@RequirePermission(PERMISSION.CONFIGURE_COMPANY)
@Controller({ path: 'local', version: '1' })
export class LocalController {
  constructor(
    private readonly settings: LocalSettingsService,
    private readonly production: ProductionService,
    private readonly credentials: LocalCredentialsService,
  ) {}

  @Get('status')
  status(): Promise<LocalStatusView> {
    return mapped(() => this.production.status());
  }

  @Put('issuer')
  async saveIssuer(
    @Body(new ZodValidationPipe(companySchema)) body: CompanyRequest,
  ): Promise<LocalStatusView> {
    await mapped(() => this.settings.saveCompany(body));
    return this.status();
  }

  @Post('certificate')
  @RequirePermission(PERMISSION.MANAGE_CERTIFICATE)
  @HttpCode(HttpStatus.OK)
  async saveCertificate(
    @Body(new ZodValidationPipe(certificateUploadSchema))
    body: CertificateUploadRequest,
  ): Promise<LocalStatusView> {
    await mapped(() => this.settings.saveCertificate(body));
    return this.status();
  }

  @Post('certificate/check')
  @RequirePermission(PERMISSION.MANAGE_CERTIFICATE)
  @HttpCode(HttpStatus.OK)
  checkCertificate(
    @Body(new ZodValidationPipe(certificateCheckSchema))
    body: CertificateCheckRequest,
  ): Promise<CertificateCheckView> {
    return mapped(() => this.production.checkCertificate(body.environment));
  }

  @Put('environment')
  changeEnvironment(
    @CurrentApiKey() identity: KeyIdentity,
    @Body(new ZodValidationPipe(environmentChangeSchema))
    body: EnvironmentChangeRequest,
  ): Promise<EnvironmentChangeView> {
    return mapped(() => this.production.changeEnvironment(identity, body));
  }

  @Get('api-keys')
  @RequirePermission(PERMISSION.MANAGE_CREDENTIALS)
  listApiKeys(): Promise<ApiKeyListItem[]> {
    return mapped(() => this.credentials.list());
  }

  @Post('api-keys')
  @RequirePermission(PERMISSION.MANAGE_CREDENTIALS)
  createApiKey(
    @Body(new ZodValidationPipe(apiKeyCreationSchema))
    body: ApiKeyCreationRequest,
  ): Promise<IssuedApiKey> {
    return mapped(() => this.credentials.create(body.profile));
  }

  @Post('api-keys/:keyId/rotate')
  @RequirePermission(PERMISSION.MANAGE_CREDENTIALS)
  @HttpCode(HttpStatus.OK)
  rotateApiKey(
    @Param('keyId', new ZodValidationPipe(keyIdSchema)) keyId: string,
  ): Promise<RotatedApiKey> {
    return mapped(() => this.credentials.rotate(keyId));
  }

  @Delete('api-keys/:keyId')
  @RequirePermission(PERMISSION.MANAGE_CREDENTIALS)
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeApiKey(
    @Param('keyId', new ZodValidationPipe(keyIdSchema)) keyId: string,
  ): Promise<void> {
    return mapped(() => this.credentials.revoke(keyId));
  }

  @Post('panel-credential/rotate')
  @RequirePermission(PERMISSION.MANAGE_CREDENTIALS)
  @HttpCode(HttpStatus.NO_CONTENT)
  rotatePanelCredential(): Promise<void> {
    return mapped(() => this.credentials.rotatePanelCredential());
  }
}
