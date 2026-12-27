import { Inject, Injectable } from '@nestjs/common';

import { NfseEnvironment } from '@config/app-config';

import { acceptsStoredRequestHash } from '@shared/operations/request-hash';
import {
  CONFIGURATION_CHANGED_DETAILS,
  NFSE_SETTINGS,
  NfseConfiguration,
  NfseSettingsProvider,
  NfseSnapshot,
} from '@shared/settings/nfse-settings.port';

import { KeyIdentity } from '@modules/access/domain/access.types';
import { PreparedDps } from '@modules/dps/domain/dps.types';
import { createDpsIdentifier } from '@modules/dps/domain/dps-identifier';
import {
  acceptsCnpjWithLetters,
  layoutForSchemaPath,
  LayoutProfile,
} from '@modules/dps/domain/layout';
import {
  DPS_PREPARER,
  DpsPreparer,
} from '@modules/dps/domain/ports/dps-preparer';
import { IssuerProfile } from '@modules/issuer/domain/issuer.types';
import {
  NormalizedIssuance,
  normalizeIssuance,
} from '@modules/issuer/domain/issuer-rules';
import {
  ISSUER_PROFILE_PROVIDER,
  IssuerProfileProvider,
} from '@modules/issuer/domain/ports/issuer-profile.provider';

import { SERIES_NOT_CONFIGURED_DETAILS } from '../domain/issuance.constants';
import {
  ISSUANCE_ERROR,
  ISSUANCE_STATE,
  IssuanceError,
  IssuanceInput,
  IssuanceOperation,
  OperationView,
  ReplacementRequest,
} from '../domain/issuance.types';
import {
  canBeSubstituted,
  dpsSourceFor,
  hashIssuanceRequest,
  hashNormalizedIssuance,
  isPreSubmission,
  issuableForDps,
  toOperationView,
} from '../domain/operation-rules';
import { summaryOfIssuance } from '../domain/operation-summary';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../domain/ports/issuance.repository';

import { IssueCommand, SubstituteCommand } from './issuance.commands';
import {
  idempotencyConflict,
  preparationFailure,
  readinessFailure,
} from './issuance-failures';
import { OperationAccessService } from './operation-access.service';
import { OperationSubmitter } from './operation-submitter.service';

const PRODUCTION_ENVIRONMENT = 'production';
const CNPJ_WITH_LETTERS = 'alphanumeric_cnpj_unsupported';
const LETTER = /[A-Z]/;

function assertSupportedDocuments(
  input: NormalizedIssuance,
  layout: LayoutProfile,
): void {
  if (acceptsCnpjWithLetters(layout)) return;

  const details = [
    { path: 'taker.cnpj', value: input.taker?.cnpj },
    { path: 'contributor.cnpj', value: input.contributor.cnpj },
  ]
    .filter(({ value }) => value !== undefined && LETTER.test(value))
    .map(({ path }) => ({
      path,
      code: CNPJ_WITH_LETTERS,
      message: CNPJ_WITH_LETTERS,
    }));
  if (details.length > 0) {
    throw new IssuanceError(ISSUANCE_ERROR.INVALID_INPUT, details);
  }
}

function assertConfiguredSeries(
  input: IssuanceInput,
  snapshot: NfseSnapshot,
): void {
  if (snapshot.dpsSeries === null || input.series === snapshot.dpsSeries)
    return;
  throw new IssuanceError(
    ISSUANCE_ERROR.INVALID_INPUT,
    SERIES_NOT_CONFIGURED_DETAILS,
  );
}

function snapshotIssuer(
  resolved: IssuerProfile,
  snapshot: NfseSnapshot,
): IssuerProfile {
  if (!snapshot.issuer) return resolved;
  const sameDocument =
    snapshot.issuer.document.type === resolved.document.type &&
    snapshot.issuer.document.value === resolved.document.value;
  if (!sameDocument) {
    throw new IssuanceError(
      ISSUANCE_ERROR.NOT_READY,
      CONFIGURATION_CHANGED_DETAILS,
    );
  }
  return snapshot.issuer;
}

@Injectable()
export class IssueOperationService {
  constructor(
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    @Inject(ISSUANCE_REPOSITORY)
    private readonly operations: IssuanceRepository,
    @Inject(DPS_PREPARER) private readonly dps: DpsPreparer,
    @Inject(ISSUER_PROFILE_PROVIDER)
    private readonly issuers: IssuerProfileProvider,
    private readonly access: OperationAccessService,
    private readonly submitter: OperationSubmitter,
  ) {}

  async issue(command: IssueCommand): Promise<OperationView> {
    return toOperationView(await this.process(command));
  }

  async substitute(command: SubstituteCommand): Promise<OperationView> {
    const original = await this.access.findForCaller(
      command.originalOperationId,
      command.identity,
    );
    const accessKey = original.nfseAccessKey;

    if (!accessKey || !canBeSubstituted(original, command.input)) {
      throw new IssuanceError(ISSUANCE_ERROR.OPERATION_CONFLICT);
    }

    const replacement: ReplacementRequest = {
      originalOperationId: original.id,
      accessKey,
      reasonCode: command.reasonCode,
      reason: command.reason,
    };

    return toOperationView(await this.process(command, replacement));
  }

  async resumeSigned(
    operation: IssuanceOperation,
    identity: KeyIdentity,
  ): Promise<OperationView> {
    const snapshot = await this.loadSnapshot(operation.environment);
    snapshotIssuer(
      await this.issuers.resolve(operation.contributorId),
      snapshot,
    );
    if (operation.layout !== this.activeLayout(snapshot)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_READY);
    }

    return toOperationView(
      await this.submitter.submit(operation, identity, snapshot),
    );
  }

  private async process(
    command: IssueCommand,
    replacement?: ReplacementRequest,
  ): Promise<IssuanceOperation> {
    this.assertCanIssue(
      command.input,
      command.identity,
      await this.settings.configuration(),
    );

    const existing = await this.operations.findByIdempotency(
      command.identity.id,
      command.idempotencyKey,
    );
    if (existing && !isPreSubmission(existing.state)) {
      await this.assertSameRequest(command, existing, replacement);
      return existing;
    }

    const snapshot = await this.loadSnapshot(command.input.environment);
    this.assertCanIssue(command.input, command.identity, snapshot);
    if (!existing) assertConfiguredSeries(command.input, snapshot);
    const profile = snapshotIssuer(
      await this.issuers.resolve(command.input.contributorId),
      snapshot,
    );
    const normalized = issuableForDps(
      normalizeIssuance(command.input, profile),
    );
    assertSupportedDocuments(normalized, this.activeLayout(snapshot));

    const operation = await this.findOrAllocate(
      command,
      existing,
      normalized,
      snapshot,
      replacement,
    );
    if (!isPreSubmission(operation.state)) return operation;

    const signed = await this.ensureSigned(
      operation,
      normalized,
      snapshot,
      replacement,
    );
    if (signed.state !== ISSUANCE_STATE.SIGNED) return signed;

    return this.submitter.submit(signed, command.identity, snapshot);
  }

  private async loadSnapshot(
    environment: NfseEnvironment,
  ): Promise<NfseSnapshot> {
    try {
      return await this.settings.snapshotFor(environment);
    } catch (error) {
      throw readinessFailure(error);
    }
  }

  private assertCanIssue(
    input: IssuanceInput,
    identity: KeyIdentity,
    configuration: Pick<
      NfseConfiguration,
      'environment' | 'productionIssuanceEnabled'
    >,
  ): void {
    if (!identity.contributorIds.includes(input.contributorId)) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_AUTHORIZED);
    }

    const { environment, productionIssuanceEnabled } = configuration;
    if (input.environment !== environment) {
      throw new IssuanceError(ISSUANCE_ERROR.INVALID_INPUT);
    }

    if (environment === PRODUCTION_ENVIRONMENT && !productionIssuanceEnabled) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_READY);
    }
  }

  private async assertSameRequest(
    command: IssueCommand,
    existing: IssuanceOperation,
    replacement?: ReplacementRequest,
  ): Promise<void> {
    const legacy = hashIssuanceRequest(command.input, replacement);
    if (existing.requestSha256 === legacy) return;

    const profile = await this.issuers.resolve(command.input.contributorId);
    const current = hashNormalizedIssuance(
      normalizeIssuance(command.input, profile),
      replacement,
    );
    const accepted = acceptsStoredRequestHash({
      stored: existing.requestSha256,
      current,
      legacy,
      existedBefore: true,
    });
    if (!accepted) throw idempotencyConflict(existing, command.identity);
  }

  private async findOrAllocate(
    command: IssueCommand,
    existing: IssuanceOperation | null,
    normalized: NormalizedIssuance,
    snapshot: NfseSnapshot,
    replacement?: ReplacementRequest,
  ): Promise<IssuanceOperation> {
    const { input, idempotencyKey, identity } = command;
    const requestSha256 = hashNormalizedIssuance(normalized, replacement);
    const layout = this.activeLayout(snapshot);

    const operation =
      existing ??
      (await this.operations.allocate({
        contributorId: input.contributorId,
        apiKeyId: identity.id,
        idempotencyKey,
        requestSha256,
        originalRequestSha256: command.originalRequestSha256 ?? null,
        replacesOperationId: replacement?.originalOperationId ?? null,
        summary: summaryOfIssuance(normalized),
        series: input.series,
        seriesFromSettings: snapshot.dpsSeries !== null,
        environment: input.environment,
        layout,
        dpsIdFor: (number) => createDpsIdentifier({ ...normalized, number }),
      }));

    if (operation.layout !== layout) {
      throw new IssuanceError(ISSUANCE_ERROR.NOT_READY);
    }

    const accepted = acceptsStoredRequestHash({
      stored: operation.requestSha256,
      current: requestSha256,
      legacy: hashIssuanceRequest(input, replacement),
      existedBefore: existing !== null,
    });
    const originalDiffers =
      command.originalRequestSha256 !== undefined &&
      operation.originalRequestSha256 !== null &&
      operation.originalRequestSha256 !== command.originalRequestSha256;
    if (!accepted || originalDiffers) {
      throw idempotencyConflict(operation, identity);
    }

    return operation;
  }

  private async ensureSigned(
    operation: IssuanceOperation,
    input: NormalizedIssuance,
    snapshot: NfseSnapshot,
    replacement?: ReplacementRequest,
  ): Promise<IssuanceOperation> {
    if (operation.state === ISSUANCE_STATE.SIGNED) return operation;

    const prepared = await this.prepareDps(
      dpsSourceFor({
        issuance: input,
        dpsNumber: operation.dpsNumber,
        replacement,
      }),
      snapshot,
    );

    const matchesOperation =
      prepared.id === operation.dpsId && prepared.layout === operation.layout;
    if (!matchesOperation) {
      throw new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
    }

    const saved = await this.operations.saveSigned({
      operationId: operation.id,
      signedXml: prepared.signedXml.toString('utf8'),
      sha256: prepared.sha256,
      certificateDigest: snapshot.certificate.digest,
    });

    return saved ?? this.access.current(operation.id);
  }

  private async prepareDps(
    source: unknown,
    snapshot: NfseSnapshot,
  ): Promise<PreparedDps> {
    try {
      return await this.dps.prepare(source, snapshot);
    } catch (error) {
      throw preparationFailure(error);
    }
  }

  private activeLayout(snapshot: NfseSnapshot): LayoutProfile {
    const layout = layoutForSchemaPath(snapshot.dpsSchemaPath);
    if (!layout) throw new IssuanceError(ISSUANCE_ERROR.NOT_READY);

    return layout;
  }
}
