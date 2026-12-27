import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_CONFIG, AppConfig, NfseEnvironment } from '@config/app-config';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import { CertificateMaterial } from '@shared/certificate/certificate.port';
import { sha256Hex } from '@shared/crypto/sha256';
import { FederalDocument } from '@shared/fiscal/federal-document';
import { allowsTransmission, DISCARD_REASON } from '@shared/operations/discard';
import {
  leaseDurationMs,
  RECONCILIATION_CLAIM,
  RECONCILIATION_POLICY,
} from '@shared/operations/operation-policy';
import { acceptsStoredRequestHash } from '@shared/operations/request-hash';
import { GovernmentResponse } from '@shared/sefin/government-response';
import {
  isGovernmentUnavailable,
  unavailabilityReason,
} from '@shared/sefin/government-unavailable';
import { SefinTarget, TlsCredential } from '@shared/sefin/mtls-client.port';
import {
  isReadinessError,
  NFSE_SETTINGS,
  NfseSettingsProvider,
  NfseSnapshot,
  readinessDetails,
} from '@shared/settings/nfse-settings.port';

import { KeyIdentity } from '@modules/access/domain/access.types';
import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '@modules/access/domain/ports/contributor.repository';
import { IssuanceOperation } from '@modules/issuance/domain/issuance.types';
import {
  OPERATION_ACCESS,
  OperationAccess,
} from '@modules/issuance/domain/ports/operation-access';
import { assertSameIssuer } from '@modules/issuer/domain/issuer-rules';
import {
  ISSUER_PROFILE_PROVIDER,
  IssuerProfileProvider,
} from '@modules/issuer/domain/ports/issuer-profile.provider';

import {
  cancellableAccessKey,
  cancellationRequestHash,
  isSignedEventIntact,
  legacyCancellationRequestHash,
} from '../domain/cancellation-rules';
import { EVENT_ERROR, EventError } from '../domain/event-error';
import {
  cancellationFromLookup,
  confirmedCancellation,
  isUsableEventResponse,
} from '../domain/event-xml';
import {
  CancelInput,
  EVENT_STATE,
  EventView,
  eventView,
  FiscalEvent,
  isPendingSubmission,
  isReconcilableEvent,
} from '../domain/events.types';
import { EVENT_GATEWAY, EventGateway } from '../domain/ports/event.gateway';
import {
  EVENT_REPOSITORY,
  EventClaim,
  EventRepository,
} from '../domain/ports/event.repository';
import { EVENT_PREPARER, EventPreparer } from '../domain/ports/event-preparer';

const PRODUCTION_ENVIRONMENT = 'production';
const EVIDENCE_PATH = 'evidence';
const EVIDENCE_REQUIRED = 'evidence_required';
const CERTIFICATE_CHANGE_EVIDENCE = 'Discarded after a certificate change';

export interface CancelCommand {
  operationId: string;
  identity: KeyIdentity;
  idempotencyKey: string;
  input: CancelInput;
}

export interface EventConsultation {
  view: EventView;
  // Safe code when SEFIN could not be consulted.
  unavailable: string | null;
}

export interface DiscardEventCommand {
  id: string;
  identity: KeyIdentity;
  evidence: string | null;
}

interface CancellableInvoice {
  operation: IssuanceOperation;
  accessKey: string;
}

function isBlockedByCertificate(
  event: FiscalEvent,
  certificate: CertificateMaterial,
): boolean {
  return (
    event.state === EVENT_STATE.SIGNED &&
    !allowsTransmission(event.transmitCertificateDigest, certificate.digest)
  );
}

function assertBlockedByCertificate(
  event: FiscalEvent,
  certificate: CertificateMaterial,
): void {
  if (!isBlockedByCertificate(event, certificate)) {
    throw new EventError(EVENT_ERROR.INVALID_TRANSITION);
  }
}

async function whenReady<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (isReadinessError(error)) {
      throw new EventError(EVENT_ERROR.NOT_READY, readinessDetails(error));
    }
    throw error;
  }
}

@Injectable()
export class EventService {
  private readonly logger = new Logger(EventService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
    @Inject(EVENT_REPOSITORY) private readonly events: EventRepository,
    @Inject(EVENT_PREPARER) private readonly preparer: EventPreparer,
    @Inject(ISSUER_PROFILE_PROVIDER)
    private readonly issuers: IssuerProfileProvider,
    @Inject(EVENT_GATEWAY) private readonly gateway: EventGateway,
    @Inject(OPERATION_ACCESS) private readonly operations: OperationAccess,
  ) {}

  async cancel(command: CancelCommand): Promise<EventView> {
    const { environment, productionIssuanceEnabled } =
      await this.settings.configuration();
    const invoice = await this.transmittableInvoice(
      command.operationId,
      command.identity,
      environment,
    );
    if (environment === PRODUCTION_ENVIRONMENT && !productionIssuanceEnabled) {
      throw new EventError(EVENT_ERROR.NOT_READY);
    }
    const contributorId = invoice.operation.contributorId;
    const author = await this.contributorDocument(contributorId);
    assertSameIssuer(author, await this.issuers.resolve(contributorId));

    const event = await this.allocate(command, invoice, author);
    if (!isPendingSubmission(event.state)) return eventView(event);

    const snapshot = await whenReady(() =>
      this.settings.snapshotFor(invoice.operation.environment),
    );
    const signed = await this.ensureSigned(
      event,
      author,
      command.input,
      snapshot,
    );
    if (signed.state !== EVENT_STATE.SIGNED) return eventView(signed);

    return eventView(
      await this.submit(signed, invoice.operation.environment, snapshot),
    );
  }

  async discard(command: DiscardEventCommand): Promise<EventView> {
    const event = await this.findResolvable(command.id, command.identity);
    if (!isPendingSubmission(event.state)) {
      throw new EventError(EVENT_ERROR.INVALID_TRANSITION);
    }

    const certificateChanged = await this.signedWithOtherCertificate(event);
    const evidence =
      command.evidence ??
      (certificateChanged ? CERTIFICATE_CHANGE_EVIDENCE : null);
    if (!evidence) {
      throw new EventError(EVENT_ERROR.INVALID_INPUT, [
        {
          path: EVIDENCE_PATH,
          code: EVIDENCE_REQUIRED,
          message: EVIDENCE_REQUIRED,
        },
      ]);
    }

    return eventView(
      await this.events.discardUnsent({
        eventId: event.id,
        operationId: event.operationId,
        apiKeyId: command.identity.id,
        evidence,
        state: event.state,
        reason: certificateChanged
          ? DISCARD_REASON.CERTIFICATE_CHANGED
          : DISCARD_REASON.CANCELLATION_DISCARDED,
      }),
    );
  }

  async transmitWithCurrentCertificate(
    id: string,
    identity: KeyIdentity,
  ): Promise<EventView> {
    const event = await this.findResolvable(id, identity);
    const environment = await this.operationEnvironment(event);
    const snapshot = await whenReady(() =>
      this.settings.snapshotFor(environment),
    );
    assertBlockedByCertificate(event, snapshot.certificate);
    const accepted = await this.events.acceptCertificate({
      eventId: id,
      certificateDigest: snapshot.certificate.digest,
    });
    return eventView(await this.submit(accepted, environment, snapshot));
  }

  async syncCancellation(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<EventView> {
    const { operation, accessKey } = await this.authorizedInvoice(
      operationId,
      identity,
    );

    const existing = await this.events.findCancellation(operationId);
    if (existing?.state === EVENT_STATE.ACCEPTED) {
      if (
        existing.accessKey !== accessKey ||
        existing.contributorId !== operation.contributorId
      ) {
        throw new EventError(EVENT_ERROR.OPERATION_CONFLICT);
      }
      return eventView(existing);
    }

    const eventXml = await this.fetchConfirmedCancellation(
      {
        environment: operation.environment,
        credential: await this.credential(),
      },
      accessKey,
    );
    const event = await this.events.recordCancellation({
      operationId,
      contributorId: operation.contributorId,
      apiKeyId: identity.id,
      accessKey,
      idempotencyKey: `sync-cancellation/${operationId}`,
      requestHash: sha256Hex(eventXml),
      eventXml,
    });
    return eventView(event);
  }

  async get(id: string, identity: KeyIdentity): Promise<EventView> {
    const event = await this.findForCaller(id, identity);

    if (event.state === EVENT_STATE.SUBMITTING) {
      await this.events.recoverExpired(id);
    }

    return eventView(await this.required(id));
  }

  async reconcile(id: string, identity: KeyIdentity): Promise<EventView> {
    return (await this.consult(id, identity)).view;
  }

  async consult(id: string, identity: KeyIdentity): Promise<EventConsultation> {
    const view = await this.get(id, identity);
    if (!isReconcilableEvent(view.state)) return { view, unavailable: null };

    const event = await this.findForCaller(id, identity);
    const target: SefinTarget = {
      environment: await this.operationEnvironment(event),
      credential: await this.credential(),
    };
    const claim = await this.events.claimReconciliation(
      id,
      RECONCILIATION_POLICY,
    );
    const unavailable =
      claim === RECONCILIATION_CLAIM.CLAIMED
        ? await this.lookUpCancellation(event, target)
        : null;

    return { view: await this.get(id, identity), unavailable };
  }

  private async findResolvable(
    id: string,
    identity: KeyIdentity,
  ): Promise<FiscalEvent> {
    if (!hasPermission(identity, PERMISSION.RESOLVE_OPERATIONS)) {
      throw new EventError(EVENT_ERROR.NOT_AUTHORIZED);
    }

    return this.findForCaller(id, identity);
  }

  // A discard must work even while no certificate can be loaded.
  private async signedWithOtherCertificate(
    event: FiscalEvent,
  ): Promise<boolean> {
    try {
      return isBlockedByCertificate(event, await this.settings.credential());
    } catch (error) {
      if (isReadinessError(error)) return false;
      throw error;
    }
  }

  private credential(): Promise<TlsCredential> {
    return whenReady(() => this.settings.credential());
  }

  private async fetchConfirmedCancellation(
    target: SefinTarget,
    accessKey: string,
  ): Promise<string> {
    const response = await this.findInvoice(target, accessKey);
    const xml = cancellationFromLookup(response, accessKey);
    if (xml === null) {
      throw new EventError(EVENT_ERROR.CANCELLATION_UNCONFIRMED);
    }
    return xml;
  }

  private async findInvoice(
    target: SefinTarget,
    accessKey: string,
  ): Promise<GovernmentResponse> {
    try {
      return await this.gateway.find(target, accessKey);
    } catch (error) {
      if (isGovernmentUnavailable(error)) {
        throw new EventError(EVENT_ERROR.NOT_READY);
      }
      throw error;
    }
  }

  private async authorizedInvoice(
    operationId: string,
    identity: KeyIdentity,
  ): Promise<CancellableInvoice> {
    const operation = await this.operations.findForCaller(
      operationId,
      identity,
    );
    const accessKey = cancellableAccessKey(operation);
    if (!accessKey) throw new EventError(EVENT_ERROR.OPERATION_CONFLICT);

    return { operation, accessKey };
  }

  private async transmittableInvoice(
    operationId: string,
    identity: KeyIdentity,
    environment: NfseEnvironment,
  ): Promise<CancellableInvoice> {
    const invoice = await this.authorizedInvoice(operationId, identity);
    if (invoice.operation.environment !== environment) {
      throw new EventError(EVENT_ERROR.INVALID_INPUT);
    }

    return invoice;
  }

  private async contributorDocument(
    contributorId: string,
  ): Promise<FederalDocument> {
    const contributor = await this.contributors.findById(contributorId);
    if (!contributor) throw new EventError(EVENT_ERROR.NOT_AUTHORIZED);

    return contributor.document;
  }

  private async allocate(
    command: CancelCommand,
    invoice: CancellableInvoice,
    author: FederalDocument,
  ): Promise<FiscalEvent> {
    const request = {
      operationId: command.operationId,
      input: command.input,
      author,
    };
    const requestHash = cancellationRequestHash(request);
    const existing = await this.events.findByIdempotency(
      command.identity.id,
      command.idempotencyKey,
    );

    const event = await this.events.allocate({
      operationId: command.operationId,
      contributorId: invoice.operation.contributorId,
      apiKeyId: command.identity.id,
      accessKey: invoice.accessKey,
      idempotencyKey: command.idempotencyKey,
      requestHash,
    });

    const accepted = acceptsStoredRequestHash({
      stored: event.requestHash,
      current: requestHash,
      legacy: legacyCancellationRequestHash(request),
      existedBefore: existing !== null,
    });
    if (!accepted) throw new EventError(EVENT_ERROR.IDEMPOTENCY_CONFLICT);

    return event;
  }

  private async ensureSigned(
    event: FiscalEvent,
    author: FederalDocument,
    reason: CancelInput,
    snapshot: NfseSnapshot,
  ): Promise<FiscalEvent> {
    if (event.state !== EVENT_STATE.PENDING) return event;

    const prepared = await this.preparer.prepare(
      { accessKey: event.accessKey, author, reason },
      snapshot,
    );

    const saved = await this.events.saveSigned({
      eventId: event.id,
      signedXml: prepared.signedXml,
      sha256: prepared.sha256,
      certificateDigest: snapshot.certificate.digest,
    });

    return saved ?? this.required(event.id);
  }

  private async submit(
    event: FiscalEvent,
    environment: NfseEnvironment,
    snapshot: Pick<NfseSnapshot, 'certificate' | 'configurationRevision'>,
  ): Promise<FiscalEvent> {
    const { certificate, configurationRevision } = snapshot;
    const { signedXml, signedXmlHash } = event;
    if (!signedXml || !signedXmlHash) return event;

    if (!isSignedEventIntact({ signedXml, signedXmlHash })) {
      throw new EventError(EVENT_ERROR.DOCUMENT_INVALID);
    }
    if (
      !allowsTransmission(event.transmitCertificateDigest, certificate.digest)
    ) {
      throw new EventError(EVENT_ERROR.CERTIFICATE_CHANGED);
    }

    const claimed = await this.events.claim({
      eventId: event.id,
      leaseMs: this.leaseMs(),
      configurationRevision,
    });
    if (!claimed) return this.required(event.id);
    if (!(await this.renewLease(claimed))) {
      this.logger.warn('Cancellation lease lost before transmission');
      await this.events.recoverExpired(event.id);
      return this.required(event.id);
    }

    const eventXml = await this.transmit(claimed, {
      environment,
      credential: certificate,
    });
    const finished = await this.events.finish({
      eventId: claimed.event.id,
      owner: claimed.owner,
      attemptNumber: claimed.event.attemptNumber,
      eventXml,
    });

    return finished ?? this.required(event.id);
  }

  private leaseMs(): number {
    return leaseDurationMs(this.config.nfse.timeoutMs);
  }

  private renewLease(claimed: EventClaim): Promise<boolean> {
    return this.events.renewLease({
      eventId: claimed.event.id,
      owner: claimed.owner,
      attemptNumber: claimed.event.attemptNumber,
      leaseExpiresAt: claimed.leaseExpiresAt,
      leaseMs: this.leaseMs(),
    });
  }

  private async operationEnvironment(
    event: FiscalEvent,
  ): Promise<NfseEnvironment> {
    return (await this.operations.current(event.operationId)).environment;
  }

  private async transmit(
    claimed: EventClaim,
    target: SefinTarget,
  ): Promise<string | null> {
    const { accessKey } = claimed.event;

    try {
      const response = await this.gateway.register(
        target,
        accessKey,
        claimed.signedXml,
      );

      return isUsableEventResponse(response)
        ? confirmedCancellation(response.body, accessKey)
        : null;
    } catch (error) {
      if (!isGovernmentUnavailable(error)) throw error;

      this.logger.warn(
        `Cancellation outcome unknown: ${unavailabilityReason(error)}`,
      );
      return null;
    }
  }

  private async lookUpCancellation(
    event: FiscalEvent,
    target: SefinTarget,
  ): Promise<string | null> {
    try {
      const result = await this.gateway.find(target, event.accessKey);
      await this.events.recordAnsweredLookup(event.id);

      const xml = cancellationFromLookup(result, event.accessKey);
      if (xml) await this.events.acceptReconciled(event.id, xml);
      return null;
    } catch (error) {
      if (!isGovernmentUnavailable(error)) throw error;

      const reason = unavailabilityReason(error);
      this.logger.warn(`Cancellation reconciliation unavailable: ${reason}`);
      return reason;
    }
  }

  private async findForCaller(
    id: string,
    identity: KeyIdentity,
  ): Promise<FiscalEvent> {
    const event = await this.events.find(id);

    if (!event || !identity.contributorIds.includes(event.contributorId)) {
      throw new EventError(EVENT_ERROR.NOT_FOUND);
    }

    return event;
  }

  private async required(id: string): Promise<FiscalEvent> {
    const event = await this.events.find(id);
    if (!event) throw new EventError(EVENT_ERROR.NOT_FOUND);

    return event;
  }
}
