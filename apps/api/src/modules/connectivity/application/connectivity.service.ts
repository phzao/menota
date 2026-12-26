import { Inject, Injectable } from '@nestjs/common';

import { NfseEnvironment } from '@config/app-config';

import { CertificateError } from '@shared/certificate/certificate.port';
import { dpsIdForPath } from '@shared/fiscal/fiscal-codes';
import { isErrorStatus } from '@shared/http/http-status';
import {
  governmentErrorSummary,
  GovernmentResponse,
  isRecord,
  toGovernmentResponse,
} from '@shared/sefin/government-response';
import {
  GovernmentService,
  MTLS_CLIENT,
  MtlsClient,
  MtlsResponse,
  TransportError,
} from '@shared/sefin/mtls-client.port';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';

import {
  ConnectivityDiagnostic,
  ConnectivityProber,
  ConnectivityTarget,
  ProbeResult,
} from '../domain/connectivity.types';
import {
  diagnoseCertificateError,
  diagnoseHttpStatus,
  diagnoseTransportFailure,
} from '../domain/probe-diagnostics';

const DPS_ID_PATTERN = /^(?:DPS)?\d{42}$/;
const IBGE_CODE_PATTERN = /^\d{7}$/;
const MAX_REPORTED_FIELDS = 12;

interface Probe {
  target: ConnectivityTarget;
  service: GovernmentService;
  method: 'HEAD' | 'GET';
  path: string;
  environment?: NfseEnvironment;
}

type GovernmentDetails = Pick<
  ProbeResult,
  'governmentError' | 'governmentResponse'
>;

type BodyFormat = NonNullable<ProbeResult['governmentResponse']>['format'];

function bodyFormat(raw: MtlsResponse, parsed: GovernmentResponse): BodyFormat {
  if (raw.body.length === 0) return 'empty';
  return parsed.malformed ? 'text' : 'json';
}

@Injectable()
export class ConnectivityService implements ConnectivityProber {
  constructor(
    @Inject(MTLS_CLIENT) private readonly client: MtlsClient,
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
  ) {}

  async probeSefin(
    dpsId: string,
    environment?: NfseEnvironment,
  ): Promise<ProbeResult> {
    if (!DPS_ID_PATTERN.test(dpsId)) {
      return this.failed(
        'sefin',
        'configuration_error',
        environment ?? (await this.environment()),
      );
    }

    return this.run({
      target: 'sefin',
      service: 'sefin',
      method: 'GET',
      path: `dps/${dpsIdForPath(dpsId)}`,
      environment,
    });
  }

  async probeMunicipality(ibgeCode: string): Promise<ProbeResult> {
    if (!IBGE_CODE_PATTERN.test(ibgeCode)) {
      return this.failed(
        'municipality',
        'configuration_error',
        await this.environment(),
      );
    }

    return this.run({
      target: 'municipality',
      service: 'parameters',
      method: 'GET',
      path: `${ibgeCode}/convenio`,
    });
  }

  private async environment(): Promise<NfseEnvironment> {
    return (await this.settings.configuration()).environment;
  }

  private async run(probe: Probe): Promise<ProbeResult> {
    const environment = probe.environment ?? (await this.environment());
    let response: MtlsResponse;

    try {
      response = await this.client.send({
        environment,
        credential: await this.settings.credential(),
        service: probe.service,
        method: probe.method,
        path: probe.path,
      });
    } catch (error) {
      if (error instanceof CertificateError) {
        return this.failed(
          probe.target,
          diagnoseCertificateError(error.code),
          environment,
        );
      }

      if (error instanceof TransportError) {
        return this.failed(
          probe.target,
          diagnoseTransportFailure(error.code),
          environment,
        );
      }

      throw error;
    }

    const diagnostic = diagnoseHttpStatus(response.status);

    return {
      service: probe.target,
      environment,
      diagnostic,
      certificateAccepted: diagnostic === 'authenticated_response',
      issuanceAuthorized: false,
      httpStatus: response.status,
      governmentRequestId: response.governmentRequestId ?? undefined,
      ...this.governmentDetails(probe, response),
    };
  }

  private governmentDetails(
    probe: Probe,
    response: MtlsResponse,
  ): GovernmentDetails {
    const reportable =
      probe.target === 'sefin' && isErrorStatus(response.status);
    if (!reportable) return {};

    const parsed = toGovernmentResponse(response);
    const format = bodyFormat(response, parsed);
    const fields = isRecord(parsed.body)
      ? Object.keys(parsed.body).slice(0, MAX_REPORTED_FIELDS)
      : undefined;

    return {
      governmentError: governmentErrorSummary(parsed.body),
      governmentResponse: {
        format,
        bytes: response.body.length,
        fields: format === 'json' ? fields : undefined,
      },
    };
  }

  private failed(
    target: ConnectivityTarget,
    diagnostic: ConnectivityDiagnostic,
    environment: NfseEnvironment,
  ): ProbeResult {
    return {
      service: target,
      environment,
      diagnostic,
      certificateAccepted: false,
      issuanceAuthorized: false,
    };
  }
}
