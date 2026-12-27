import type { IssuerProfile } from '../modules/issuer/domain/issuer.types';

export const APP_CONFIG = 'APP_CONFIG';

export type NodeEnvironment = 'development' | 'test' | 'production';

export const NFSE_ENVIRONMENTS = ['restricted', 'production'] as const;

export type NfseEnvironment = (typeof NFSE_ENVIRONMENTS)[number];

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

export interface CertificateSettings {
  path: string;
  password: string;
}

export interface HttpSettings {
  nodeEnv: NodeEnvironment;
  port: number;
  host: string;
  corsOrigins: string[];
  logLevel: LogLevel;
  swaggerEnabled: boolean;
  bodyLimitBytes: number;
}

export interface NfseSettings {
  environment: NfseEnvironment;
  sefinBaseUrl: URL;
  parametersBaseUrl: URL;
  timeoutMs: number;
  maxResponseBytes: number;
  issuer: IssuerProfile | null;
  certificate: CertificateSettings | null;
  dpsSchemaPath: string | null;
  productionIssuanceEnabled: boolean;
}

export interface ApiKeySettings {
  secrets: Readonly<Record<string, string>>;
  activeVersion: string;
}

export const APP_MODE = {
  SERVER: 'server',
  LOCAL: 'local',
} as const;

export type AppMode = (typeof APP_MODE)[keyof typeof APP_MODE];

export interface LocalStorageSettings {
  secretsDirectory: string;
  backupDirectory: string;
  panelDirectory: string;
  schemasDirectory: string;
  encryptionKey: Buffer;
}

export interface AppConfig {
  mode: AppMode;
  local: LocalStorageSettings | null;
  http: HttpSettings;
  database: { url: string };
  nfse: NfseSettings;
  apiKeys: ApiKeySettings;
}
