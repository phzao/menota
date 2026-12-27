import type { NfseEnvironment } from '@config/app-config';

import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

export const SETTINGS_REPOSITORY = 'SETTINGS_REPOSITORY';

export interface StoredCertificate {
  file: string;
  passwordSealed: string;
  digest: string;
  subject: string;
  issuer: string;
  validFrom: Date;
  validTo: Date;
  savedAt: Date;
}

export interface StoredSettings {
  issuer: IssuerProfile | null;
  environment: NfseEnvironment;
  productionEnabledAt: Date | null;
  productionEnabledBy: string | null;
  productionSefinDigest: string | null;
  productionSefinCheckedAt: Date | null;
  certificate: StoredCertificate | null;
  revocationState: unknown;
  lastManualBackupAt: Date | null;
  dpsSeries: string;
  configurationRevision: string | null;
}

export interface PendingTransmissions {
  issuances: number;
  events: number;
}

export interface IssuerChange {
  issuer: IssuerProfile;
  clearCertificate: boolean;
}

export interface ProductionActivation {
  enabledBy: string;
  enabledAt: Date;
}

export interface ProductionSefinCheck {
  digest: string;
  checkedAt: Date;
}

export interface SettingsRepository {
  read(): Promise<StoredSettings>;
  saveIssuer(change: IssuerChange): Promise<StoredSettings>;
  saveCertificate(certificate: StoredCertificate): Promise<StoredSettings>;
  clearCertificate(): Promise<StoredSettings>;
  saveRevocationState(state: unknown): Promise<void>;
  hasFiscalActivity(): Promise<boolean>;
  saveProductionSefinCheck(
    check: ProductionSefinCheck,
  ): Promise<StoredSettings>;
  enableProduction(activation: ProductionActivation): Promise<StoredSettings>;
  useRestricted(): Promise<PendingTransmissions>;
  recordManualBackup(at: Date): Promise<void>;
  saveDpsSeries(series: string): Promise<StoredSettings>;
}
