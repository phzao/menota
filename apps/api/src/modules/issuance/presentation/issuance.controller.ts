import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';

import { PERMISSION } from '@shared/access/permissions';
import { errorsMappedBy } from '@shared/http/mapped-errors';
import { ZodValidationPipe } from '@shared/http/zod-validation.pipe';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { ApiKeyGuard } from '@modules/access/presentation/api-key.guard';
import { CurrentApiKey } from '@modules/access/presentation/current-api-key.decorator';
import { RequirePermission } from '@modules/access/presentation/require-permission.decorator';

import { CertificateChangeService } from '../application/certificate-change.service';
import {
  OperationListFilter,
  OperationQueryService,
} from '../application/operation-query.service';
import {
  OperationSituationService,
  OperationSituationView,
} from '../application/operation-situation.service';
import { ReconcileOperationService } from '../application/reconcile-operation.service';
import { RequestIssuanceService } from '../application/request-issuance.service';
import { ResolveOperationService } from '../application/resolve-operation.service';
import { ReviewRejectionService } from '../application/review-rejection.service';
import {
  AttemptView,
  CERTIFICATE_CHANGE_ACTION,
  CertificateChangeAction,
  IssuanceRequest,
  issuanceRequestSchema,
  OperationPage,
  OperationView,
  SimilarOperations,
} from '../domain/issuance.types';

import {
  CertificateDecisionRequest,
  certificateDecisionSchema,
  idempotencyKeySchema,
  operationIdSchema,
  OperationListRequest,
  operationListSchema,
  ResolutionRequest,
  resolutionSchema,
  SimilarOperationsRequest,
  similarOperationsSchema,
  SubstitutionRequest,
  substitutionSchema,
} from './dto/issuance.dto';
import { IdempotencyKeyHeader } from './idempotency-key.decorator';
import { toHttpError } from './issuance-error.mapper';

const PDF_CONTENT_TYPE = 'application/pdf';
const PRIVATE_DOCUMENT_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

const XML_CONTENT_TYPE = 'application/xml; charset=utf-8';
const DAY_MS = 86_400_000;
const BRASILIA_DAY_START = 'T00:00:00-03:00';

function danfseDisposition(operationId: string): string {
  return `attachment; filename="danfse-${operationId}.pdf"`;
}

function xmlDisposition(operationId: string): string {
  return `attachment; filename="nfse-${operationId}.xml"`;
}

function startOfDay(day: string | undefined): Date | null {
  return day ? new Date(`${day}${BRASILIA_DAY_START}`) : null;
}

function toListFilter(query: OperationListRequest): OperationListFilter {
  const to = startOfDay(query.to);
  return {
    from: startOfDay(query.from),
    to: to ? new Date(to.getTime() + DAY_MS) : null,
    takerDocument: query.taker ?? null,
    status: query.state ?? null,
    page: query.page,
  };
}

const mapped = errorsMappedBy(toHttpError);

@ApiTags('Operations')
@ApiBearerAuth()
@UseGuards(ApiKeyGuard)
@RequirePermission(PERMISSION.ISSUE)
@Controller({ path: 'operations', version: '1' })
export class IssuanceController {
  constructor(
    private readonly issuer: RequestIssuanceService,
    private readonly query: OperationQueryService,
    private readonly reconciler: ReconcileOperationService,
    private readonly resolver: ResolveOperationService,
    private readonly certificateChanges: CertificateChangeService,
    private readonly rejections: ReviewRejectionService,
    private readonly situations: OperationSituationService,
  ) {}

  @Post('issue')
  issue(
    @CurrentApiKey() identity: KeyIdentity,
    @Body(new ZodValidationPipe(issuanceRequestSchema))
    request: IssuanceRequest,
    @IdempotencyKeyHeader(new ZodValidationPipe(idempotencyKeySchema))
    idempotencyKey: string,
  ): Promise<OperationView> {
    return mapped(() =>
      this.issuer.issue({ request, idempotencyKey, identity }),
    );
  }

  @Post(':id/substitute')
  substitute(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(substitutionSchema)) body: SubstitutionRequest,
    @IdempotencyKeyHeader(new ZodValidationPipe(idempotencyKeySchema))
    idempotencyKey: string,
  ): Promise<OperationView> {
    return mapped(() =>
      this.issuer.substitute({
        originalOperationId: id,
        request: body.input,
        reasonCode: body.reasonCode,
        reason: body.reason,
        idempotencyKey,
        identity,
      }),
    );
  }

  @Get()
  list(
    @CurrentApiKey() identity: KeyIdentity,
    @Query(new ZodValidationPipe(operationListSchema))
    query: OperationListRequest,
  ): Promise<OperationPage> {
    return mapped(() => this.query.list(identity, toListFilter(query)));
  }

  @Get('by-idempotency-key')
  getByIdempotencyKey(
    @CurrentApiKey() identity: KeyIdentity,
    @IdempotencyKeyHeader(new ZodValidationPipe(idempotencyKeySchema))
    idempotencyKey: string,
  ): Promise<OperationView> {
    return mapped(() =>
      this.query.getByIdempotencyKey(idempotencyKey, identity),
    );
  }

  @Get('similar')
  similar(
    @CurrentApiKey() identity: KeyIdentity,
    @Query(new ZodValidationPipe(similarOperationsSchema))
    query: SimilarOperationsRequest,
    @IdempotencyKeyHeader(
      new ZodValidationPipe(idempotencyKeySchema.optional()),
    )
    idempotencyKey: string | undefined,
  ): Promise<SimilarOperations> {
    return mapped(() =>
      this.query.similar(
        {
          contributorId: query.contributorId,
          environment: query.environment,
          takerDocument: query.taker,
          serviceAmount: query.amount,
          idempotencyKey: idempotencyKey ?? null,
        },
        identity,
      ),
    );
  }

  @Get(':id/xml')
  async xml(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const xml = await mapped(() => this.query.xml(id, identity));

    await reply
      .headers(PRIVATE_DOCUMENT_HEADERS)
      .header('Content-Disposition', xmlDisposition(id))
      .type(XML_CONTENT_TYPE)
      .send(xml);
  }

  @Get(':id/attempts')
  attempts(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<AttemptView[]> {
    return mapped(() => this.query.attempts(id, identity));
  }

  @Get(':id/situation')
  situation(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<OperationSituationView> {
    return mapped(() => this.situations.get(id, identity));
  }

  @Get(':id')
  get(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<OperationView> {
    return mapped(() => this.query.get(id, identity));
  }

  @Get(':id/danfse')
  async danfse(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const pdf = await mapped(() => this.query.getDanfse(id, identity));

    await reply
      .headers(PRIVATE_DOCUMENT_HEADERS)
      .header('Content-Disposition', danfseDisposition(id))
      .type(PDF_CONTENT_TYPE)
      .send(pdf);
  }

  @Post(':id/reconcile')
  @HttpCode(HttpStatus.OK)
  reconcile(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
  ): Promise<OperationView> {
    return mapped(() => this.reconciler.reconcile(id, identity));
  }

  @Post(':id/resolve')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(resolutionSchema)) body: ResolutionRequest,
  ): Promise<OperationView> {
    return mapped(() =>
      this.resolver.resolve({
        operationId: id,
        identity,
        outcome: body.outcome,
        evidence: body.evidence,
        accessKey: body.accessKey ?? null,
      }),
    );
  }

  @Post(':id/confirm-rejection')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  confirmRejection(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(certificateDecisionSchema))
    body: CertificateDecisionRequest,
  ): Promise<OperationView> {
    return mapped(() =>
      this.rejections.confirm({
        operationId: id,
        identity,
        evidence: body.evidence,
      }),
    );
  }

  @Post(':id/correct-rejection')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  correctRejection(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(certificateDecisionSchema))
    body: CertificateDecisionRequest,
  ): Promise<OperationView> {
    return mapped(() =>
      this.rejections.correct({
        operationId: id,
        identity,
        evidence: body.evidence,
      }),
    );
  }

  @Post(':id/transmit-with-current-certificate')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  transmitWithCurrentCertificate(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(certificateDecisionSchema))
    body: CertificateDecisionRequest,
  ): Promise<OperationView> {
    return this.decideCertificateChange(
      id,
      identity,
      CERTIFICATE_CHANGE_ACTION.TRANSMIT,
      body.evidence,
    );
  }

  @Post(':id/discard')
  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  discard(
    @CurrentApiKey() identity: KeyIdentity,
    @Param('id', new ZodValidationPipe(operationIdSchema)) id: string,
    @Body(new ZodValidationPipe(certificateDecisionSchema))
    body: CertificateDecisionRequest,
  ): Promise<OperationView> {
    return this.decideCertificateChange(
      id,
      identity,
      CERTIFICATE_CHANGE_ACTION.DISCARD,
      body.evidence,
    );
  }

  private decideCertificateChange(
    operationId: string,
    identity: KeyIdentity,
    action: CertificateChangeAction,
    evidence: string,
  ): Promise<OperationView> {
    return mapped(() =>
      this.certificateChanges.resolve({
        operationId,
        identity,
        action,
        evidence,
      }),
    );
  }
}
