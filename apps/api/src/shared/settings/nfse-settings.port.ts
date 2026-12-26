import type { NfseEnvironment } from '@config/app-config';

import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import type { CertificateMaterial } from '../certificate/certificate.port';
import { CertificateError } from '../certificate/certificate.port';
import { DomainError } from '../errors/domain-error';
import type { ValidationDetail } from '../errors/validation-details';

export const NFSE_SETTINGS = 'NFSE_SETTINGS';

export interface NfseConfiguration {
  environment: NfseEnvironment;
  productionIssuanceEnabled: boolean;
  dpsSchemaPath: string | null;
  dpsSeries: string | null;
  configurationRevision: string | null;
}

export interface NfseSnapshot {
  readonly environment: NfseEnvironment;
  readonly productionIssuanceEnabled: boolean;
  readonly dpsSchemaPath: string;
  readonly dpsSeries: string | null;
  readonly configurationRevision: string | null;
  readonly certificate: CertificateMaterial;
  readonly issuer: IssuerProfile | null;
}

export interface NfseSettingsProvider {
  configuration(): Promise<NfseConfiguration>;
  credential(): Promise<CertificateMaterial>;
  snapshot(): Promise<NfseSnapshot>;
  snapshotFor(operationEnvironment: NfseEnvironment): Promise<NfseSnapshot>;
}

export const SETTINGS_ERROR = {
  LAYOUT_UNAVAILABLE: 'layout_unavailable',
  REVOCATION_UNVERIFIED: 'revocation_unverified',
  CLOCK_OUT_OF_SYNC: 'clock_out_of_sync',
  ENVIRONMENT_CHANGED: 'environment_changed',
  PRODUCTION_DISABLED: 'production_disabled',
  SETTINGS_BUSY: 'settings_busy',
  SETTINGS_LOCK_LOST: 'settings_lock_lost',
  RESTORE_IN_PROGRESS: 'restore_in_progress',
} as const;

export type SettingsErrorCode =
  (typeof SETTINGS_ERROR)[keyof typeof SETTINGS_ERROR];

export class SettingsError extends DomainError<SettingsErrorCode> {
  constructor(code: SettingsErrorCode) {
    super(code);
  }
}

export function isReadinessError(
  error: unknown,
): error is CertificateError | SettingsError {
  return error instanceof CertificateError || error instanceof SettingsError;
}

const READINESS_PATH = 'readiness';
const CONFIGURATION_CHANGED = 'configuration_changed';

export const CONFIGURATION_CHANGED_DETAILS: ValidationDetail[] = [
  {
    path: READINESS_PATH,
    code: CONFIGURATION_CHANGED,
    message: CONFIGURATION_CHANGED,
  },
];

export const RESTORE_IN_PROGRESS_DETAILS: ValidationDetail[] = [
  {
    path: READINESS_PATH,
    code: SETTINGS_ERROR.RESTORE_IN_PROGRESS,
    message: SETTINGS_ERROR.RESTORE_IN_PROGRESS,
  },
];

const PRODUCTION_ENVIRONMENT: NfseEnvironment = 'production';

export interface TransmissionFacts {
  operationEnvironment: NfseEnvironment;
  configuration: Pick<
    NfseConfiguration,
    'environment' | 'productionIssuanceEnabled'
  >;
  clockBlocked: boolean;
  revocationAllowsProduction: boolean;
}

export function transmissionProblem(
  facts: TransmissionFacts,
): SettingsErrorCode | null {
  if (facts.clockBlocked) return SETTINGS_ERROR.CLOCK_OUT_OF_SYNC;
  if (facts.operationEnvironment !== facts.configuration.environment) {
    return SETTINGS_ERROR.ENVIRONMENT_CHANGED;
  }
  if (facts.operationEnvironment !== PRODUCTION_ENVIRONMENT) return null;
  if (!facts.configuration.productionIssuanceEnabled) {
    return SETTINGS_ERROR.PRODUCTION_DISABLED;
  }
  return facts.revocationAllowsProduction
    ? null
    : SETTINGS_ERROR.REVOCATION_UNVERIFIED;
}

export function readinessDetails(
  error: CertificateError | SettingsError,
): ValidationDetail[] {
  return [{ path: READINESS_PATH, code: error.code, message: error.code }];
}
