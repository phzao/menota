import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import type { NfseEnvironment } from '@config/app-config';

import type {
  CertificateMaterial,
  CertificateProvider,
} from '@shared/certificate/certificate.port';
import { CertificateError } from '@shared/certificate/certificate.port';
import type {
  SefinTarget,
  TlsCredential,
} from '@shared/sefin/mtls-client.port';
import type { NfseSnapshot } from '@shared/settings/nfse-settings.port';

import type { PreparedDps } from '@modules/dps/domain/dps.types';
import { dpsInputSchema } from '@modules/dps/domain/dps.types';
import { createDpsIdentifier } from '@modules/dps/domain/dps-identifier';
import {
  layoutForSchemaPath,
  RESTRICTED_LAYOUT_PROFILE,
} from '@modules/dps/domain/layout';
import type { DpsPreparer } from '@modules/dps/domain/ports/dps-preparer';
import type { IssuanceRepository } from '@modules/issuance/domain/ports/issuance.repository';
import type {
  GatewayResponse,
  NfseGateway,
} from '@modules/issuance/domain/ports/nfse.gateway';

type Reply = GatewayResponse | Error;

const REQUESTED_DPS = 'REQUESTED_DPS';
const DPS_ID = /<infDPS Id="([^"]+)"/;

function encodedXml(xml: string): { nfseXmlGZipB64: string } {
  return { nfseXmlGZipB64: gzipSync(Buffer.from(xml)).toString('base64') };
}

// Without a DPS id, the fake gateway answers for the DPS it was asked about.
export function authorizedReply(
  accessKey: string,
  dpsId: string = REQUESTED_DPS,
): GatewayResponse {
  const xml = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${accessKey}"><DPS><infDPS Id="${dpsId}"/></DPS></infNFSe></NFSe>`;

  return { status: 201, body: encodedXml(xml), malformed: false };
}

function answeringFor(reply: GatewayResponse, dpsId: string): GatewayResponse {
  const { body } = reply;
  if (
    typeof body !== 'object' ||
    body === null ||
    !('nfseXmlGZipB64' in body) ||
    typeof body.nfseXmlGZipB64 !== 'string'
  ) {
    return reply;
  }

  const xml = gunzipSync(Buffer.from(body.nfseXmlGZipB64, 'base64'));
  return {
    ...reply,
    body: encodedXml(xml.toString('utf8').replace(REQUESTED_DPS, dpsId)),
  };
}

export function statusReply(
  status: number,
  body: unknown = null,
): GatewayResponse {
  return { status, body, malformed: false };
}

export class FakeNfseGateway implements NfseGateway {
  submissions = 0;
  environments: NfseEnvironment[] = [];
  credentials: TlsCredential[] = [];
  submitReply: Reply = statusReply(500);
  findReply: Reply = statusReply(404);
  retrieveReply: Reply = statusReply(404);
  private releaseSubmission: (() => void) | null = null;
  private holdSubmissions = false;
  private requestedDps = '';

  holdNextSubmission(): void {
    this.holdSubmissions = true;
  }

  release(): void {
    this.holdSubmissions = false;
    this.releaseSubmission?.();
  }

  async submitDps(
    target: SefinTarget,
    signedXml: string,
  ): Promise<GatewayResponse> {
    this.submissions += 1;
    const requestedDps = DPS_ID.exec(signedXml)?.[1] ?? '';
    this.record(target);

    if (this.holdSubmissions) {
      await new Promise<void>((resolve) => {
        this.releaseSubmission = resolve;
      });
    }

    return answeringFor(this.answer(this.submitReply), requestedDps);
  }

  async findDps(target: SefinTarget, dpsId: string): Promise<GatewayResponse> {
    this.record(target);
    this.requestedDps = dpsId;
    return this.answer(this.findReply);
  }

  async retrieveNfse(target: SefinTarget): Promise<GatewayResponse> {
    this.record(target);
    return answeringFor(this.answer(this.retrieveReply), this.requestedDps);
  }

  private record(target: SefinTarget): void {
    this.environments.push(target.environment);
    this.credentials.push(target.credential);
  }

  private answer(reply: Reply): GatewayResponse {
    if (reply instanceof Error) throw reply;
    return reply;
  }
}

export class FakeDpsPreparer implements DpsPreparer {
  async prepare(
    source: unknown,
    snapshot?: NfseSnapshot,
  ): Promise<PreparedDps> {
    const input = dpsInputSchema.parse(source);
    const id = createDpsIdentifier(input);
    const signedXml = Buffer.from(
      `<DPS xmlns="http://www.sped.fazenda.gov.br/nfse"><infDPS Id="${id}"/></DPS>`,
    );

    return {
      id,
      layout:
        (snapshot?.dpsSchemaPath &&
          layoutForSchemaPath(snapshot.dpsSchemaPath)) ||
        RESTRICTED_LAYOUT_PROFILE,
      signedXml,
      sha256: createHash('sha256').update(signedXml).digest('hex'),
    };
  }
}

export class FakeCertificateProvider implements CertificateProvider {
  available = true;
  generation = 0;

  replaceCertificate(): void {
    this.generation += 1;
  }

  async load(): Promise<CertificateMaterial> {
    if (!this.available) throw new CertificateError('configuration_error');

    const label = `synthetic-${this.generation}`;
    return {
      pfx: Buffer.from(label),
      passphrase: label,
      privateKeyPem: label,
      certificatePem: label,
      expiresAt: new Date(Date.now() + 86_400_000),
      digest: createHash('sha256').update(label).digest('hex'),
    };
  }
}

export class SimulatedCrash extends Error {}

export function crashBeforeNextSubmission(
  repository: IssuanceRepository,
): void {
  jest
    .spyOn(repository, 'claim')
    .mockRejectedValueOnce(new SimulatedCrash('Simulated crash'));
}
