import { Inject, Injectable } from '@nestjs/common';

import { NfseEnvironment } from '@config/app-config';

import {
  CERTIFICATE_PROVIDER,
  CertificateMaterial,
  CertificateProvider,
  isCertificateUnreadable,
} from '../certificate/certificate.port';
import { allowsProduction } from '../certificate/revocation';
import {
  REVOCATION_MONITOR,
  RevocationMonitor,
} from '../certificate/revocation-monitor';
import { CLOCK_MONITOR, CLOCK_STATUS, ClockMonitor } from '../sefin/clock';

import {
  ConfigurationReading,
  NFSE_CONFIGURATION_SOURCE,
  NfseConfigurationSource,
} from './nfse-configuration.source';
import {
  NfseConfiguration,
  NfseSettingsProvider,
  NfseSnapshot,
  SETTINGS_ERROR,
  SettingsError,
  SettingsErrorCode,
  transmissionProblem,
} from './nfse-settings.port';
import { RestoreGate } from './store/restore-gate';

const PRODUCTION_ENVIRONMENT: NfseEnvironment = 'production';

function readinessProblem(
  environment: NfseEnvironment,
  clockBlocked: boolean,
  revocationAllowsProduction: boolean,
): SettingsErrorCode | null {
  if (clockBlocked) return SETTINGS_ERROR.CLOCK_OUT_OF_SYNC;
  if (environment === PRODUCTION_ENVIRONMENT && !revocationAllowsProduction) {
    return SETTINGS_ERROR.REVOCATION_UNVERIFIED;
  }
  return null;
}

@Injectable()
export class NfseSettingsService implements NfseSettingsProvider {
  constructor(
    @Inject(NFSE_CONFIGURATION_SOURCE)
    private readonly source: NfseConfigurationSource,
    @Inject(CERTIFICATE_PROVIDER)
    private readonly certificates: CertificateProvider,
    @Inject(REVOCATION_MONITOR)
    private readonly revocation: RevocationMonitor,
    @Inject(CLOCK_MONITOR) private readonly clock: ClockMonitor,
    private readonly gate: RestoreGate,
  ) {}

  configuration(): Promise<NfseConfiguration> {
    return this.source.configuration();
  }

  credential(): Promise<CertificateMaterial> {
    return this.certificates.load();
  }

  snapshot(): Promise<NfseSnapshot> {
    return this.consistentSnapshot(null);
  }

  snapshotFor(operationEnvironment: NfseEnvironment): Promise<NfseSnapshot> {
    return this.consistentSnapshot(operationEnvironment);
  }

  private async consistentSnapshot(
    operationEnvironment: NfseEnvironment | null,
  ): Promise<NfseSnapshot> {
    this.gate.assertOpen();
    const { reading, certificate } = await this.readingWithCertificate();
    const { configuration, issuer } = reading;
    const { dpsSchemaPath } = configuration;
    if (!dpsSchemaPath) {
      throw new SettingsError(SETTINGS_ERROR.LAYOUT_UNAVAILABLE);
    }

    const clockBlocked =
      this.clock.assessment().status === CLOCK_STATUS.BLOCKED;
    const revocationAllowsProduction = allowsProduction(
      this.revocation.assessment(certificate.digest),
    );
    const problem = operationEnvironment
      ? transmissionProblem({
          operationEnvironment,
          configuration,
          clockBlocked,
          revocationAllowsProduction,
        })
      : readinessProblem(
          configuration.environment,
          clockBlocked,
          revocationAllowsProduction,
        );
    if (problem) throw new SettingsError(problem);

    return Object.freeze({
      ...configuration,
      dpsSchemaPath,
      certificate,
      issuer,
    });
  }

  // One read of the settings row names the issuer, the environment and the
  // certificate file, which is never overwritten.
  private async readingWithCertificate(): Promise<{
    reading: ConfigurationReading;
    certificate: CertificateMaterial;
  }> {
    const reading = await this.source.read();
    try {
      return {
        reading,
        certificate: await this.certificates.load(reading.stored),
      };
    } catch (error) {
      if (!isCertificateUnreadable(error)) throw error;

      // A replacement may have removed the file after the read.
      const current = await this.source.read();
      const unchanged =
        current.stored?.certificate?.file === reading.stored?.certificate?.file;
      if (unchanged) throw error;
      return {
        reading: current,
        certificate: await this.certificates.load(current.stored),
      };
    }
  }
}
