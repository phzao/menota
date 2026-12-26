import { resolve } from 'node:path';

import { z } from 'zod';

import {
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIME_CODES,
  SPECIAL_REGIME_CODES,
} from '../modules/dps/domain/dps.constants';
import {
  layoutForSchemaPath,
  PRODUCTION_102_LAYOUT_PROFILE,
} from '../modules/dps/domain/layout';
import type { IssuerProfile } from '../modules/issuer/domain/issuer.types';
import { validateIssuerProfile } from '../modules/issuer/domain/issuer-profile-input';
import type { LocalSecrets } from '../shared/secrets/local-secrets';
import { encryptionKeyOf } from '../shared/secrets/local-secrets';

import type {
  ApiKeySettings,
  AppConfig,
  AppMode,
  CertificateSettings,
  LocalStorageSettings,
} from './app-config';
import { APP_MODE } from './app-config';
import { ConfigurationError } from './configuration.error';
import { resolveOfficialUrl } from './nfse-endpoints';

const MIN_API_KEY_SECRET_LENGTH = 32;

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const booleanFlag = z.enum(['true', 'false']).default('false');

export const LOCAL_DEFAULT_DIRECTORIES = {
  SECRETS: '/var/lib/me-nota/secrets',
  BACKUPS: '/var/lib/me-nota/backups',
  PANEL: '/var/lib/me-nota/panel',
} as const;

export const BUNDLED_SCHEMAS_DIRECTORY = resolve(
  __dirname,
  '../../../../schemas',
);

export const SERVER_ONLY_VARIABLES = [
  'NFSE_ISSUER_DOCUMENT',
  'NFSE_ISSUER_MUNICIPALITY_CODE',
  'NFSE_ISSUER_MUNICIPAL_REGISTRATION',
  'NFSE_ISSUER_SIMPLE_NATIONAL_OPTION',
  'NFSE_ISSUER_SPECIAL_REGIME',
  'NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME',
  'NFSE_CERTIFICATE_PATH',
  'NFSE_CERTIFICATE_PASSWORD',
  'NFSE_PRODUCTION_ISSUANCE_ENABLED',
  'NFSE_API_KEY_SECRETS',
  'NFSE_ACTIVE_KEY_VERSION',
  'NFSE_ENVIRONMENT',
  'NFSE_DPS_XSD_PATH',
] as const;

const modeSchema = z
  .enum([APP_MODE.SERVER, APP_MODE.LOCAL])
  .default(APP_MODE.SERVER);

const apiKeySecrets = z
  .string()
  .min(1)
  .transform((value, context) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;

      context.addIssue({ code: 'custom', message: 'Must be valid JSON' });
      return z.NEVER;
    }
  })
  .pipe(z.record(z.string().min(1), z.string().min(MIN_API_KEY_SECRET_LENGTH)));

const envSchema = z.object({
  ME_NOTA_MODE: modeSchema,
  ME_NOTA_SECRETS_DIR: z
    .string()
    .trim()
    .min(1)
    .default(LOCAL_DEFAULT_DIRECTORIES.SECRETS),
  ME_NOTA_BACKUP_DIR: z
    .string()
    .trim()
    .min(1)
    .default(LOCAL_DEFAULT_DIRECTORIES.BACKUPS),
  ME_NOTA_PANEL_DIR: z
    .string()
    .trim()
    .min(1)
    .default(LOCAL_DEFAULT_DIRECTORIES.PANEL),
  ME_NOTA_SCHEMAS_DIR: z
    .string()
    .trim()
    .min(1)
    .default(BUNDLED_SCHEMAS_DIRECTORY),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),
  SWAGGER_ENABLED: booleanFlag,
  BODY_LIMIT_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(10485760)
    .default(1048576),
  DATABASE_URL: z.string().trim().min(1),
  NFSE_ENVIRONMENT: z.enum(['restricted', 'production']).default('restricted'),
  NFSE_CERTIFICATE_PATH: optionalText,
  NFSE_CERTIFICATE_PASSWORD: optionalText,
  NFSE_EXPECTED_CNPJ: optionalText,
  NFSE_ISSUER_DOCUMENT: optionalText,
  NFSE_ISSUER_MUNICIPALITY_CODE: optionalText,
  NFSE_ISSUER_MUNICIPAL_REGISTRATION: optionalText,
  NFSE_ISSUER_SIMPLE_NATIONAL_OPTION: optionalText.pipe(
    z.enum(SIMPLE_NATIONAL_OPTIONS).optional(),
  ),
  NFSE_ISSUER_SPECIAL_REGIME: optionalText.pipe(
    z.enum(SPECIAL_REGIME_CODES).optional(),
  ),
  NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME: optionalText.pipe(
    z.enum(SIMPLE_NATIONAL_TAX_REGIME_CODES).optional(),
  ),
  NFSE_SEFIN_BASE_URL: optionalText,
  NFSE_PARAMETERS_BASE_URL: optionalText,
  NFSE_HTTP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(30000)
    .default(10000),
  NFSE_MAX_RESPONSE_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(1048576)
    .default(131072),
  NFSE_DPS_XSD_PATH: optionalText,
  NFSE_PRODUCTION_ISSUANCE_ENABLED: booleanFlag,
  NFSE_API_KEY_SECRETS: apiKeySecrets.optional(),
  NFSE_ACTIVE_KEY_VERSION: optionalText,
});

type ParsedEnvironment = z.infer<typeof envSchema>;

export function readAppMode(source: NodeJS.ProcessEnv): AppMode {
  const result = modeSchema.safeParse(source.ME_NOTA_MODE?.trim() || undefined);
  if (!result.success) {
    throw new ConfigurationError('ME_NOTA_MODE must be "server" or "local"');
  }
  return result.data;
}

function assertNoServerOnlyVariables(source: NodeJS.ProcessEnv): void {
  const present = SERVER_ONLY_VARIABLES.filter((name) =>
    Boolean(source[name]?.trim()),
  );
  if (present.length > 0) {
    throw new ConfigurationError(
      `ME_NOTA_MODE=local is configured through the panel; remove ${present.join(', ')}`,
    );
  }
}

function serverApiKeys(env: ParsedEnvironment): ApiKeySettings {
  const secrets = env.NFSE_API_KEY_SECRETS;
  const activeVersion = env.NFSE_ACTIVE_KEY_VERSION;
  if (!secrets || !activeVersion) {
    throw new ConfigurationError(
      'NFSE_API_KEY_SECRETS and NFSE_ACTIVE_KEY_VERSION are required (pnpm --filter @nfse/api secrets:generate)',
    );
  }
  if (!secrets[activeVersion]) {
    throw new ConfigurationError(
      'NFSE_ACTIVE_KEY_VERSION must reference a key in NFSE_API_KEY_SECRETS',
    );
  }
  return { secrets, activeVersion };
}

function localStorage(
  env: ParsedEnvironment,
  secrets: LocalSecrets,
): LocalStorageSettings {
  return {
    secretsDirectory: env.ME_NOTA_SECRETS_DIR,
    backupDirectory: env.ME_NOTA_BACKUP_DIR,
    panelDirectory: env.ME_NOTA_PANEL_DIR,
    schemasDirectory: env.ME_NOTA_SCHEMAS_DIR,
    encryptionKey: encryptionKeyOf(secrets),
  };
}

export function loadAppConfig(
  source: NodeJS.ProcessEnv,
  localSecrets: LocalSecrets | null = null,
): AppConfig {
  const mode = readAppMode(source);
  if (mode === APP_MODE.LOCAL) {
    assertNoServerOnlyVariables(source);
    if (!localSecrets) {
      throw new ConfigurationError(
        'ME_NOTA_MODE=local requires the secrets volume to be loaded first',
      );
    }
  }

  const result = envSchema.safeParse(source);

  if (!result.success) {
    throw new ConfigurationError(
      `Invalid environment configuration: ${z.prettifyError(result.error)}`,
    );
  }

  const env = result.data;
  if (env.NFSE_EXPECTED_CNPJ) {
    throw new ConfigurationError(
      'NFSE_EXPECTED_CNPJ was replaced by NFSE_ISSUER_DOCUMENT',
    );
  }
  const issuer = issuerSettings(env);

  if (env.NODE_ENV === 'production' && !source.CORS_ORIGINS?.trim()) {
    throw new ConfigurationError(
      'CORS_ORIGINS must be explicitly configured in production',
    );
  }

  const local =
    mode === APP_MODE.LOCAL && localSecrets
      ? localStorage(env, localSecrets)
      : null;
  const apiKeys: ApiKeySettings =
    localSecrets && local
      ? {
          secrets: localSecrets.apiKeySecrets,
          activeVersion: localSecrets.activeKeyVersion,
        }
      : serverApiKeys(env);

  if (env.NFSE_PRODUCTION_ISSUANCE_ENABLED === 'true') {
    if (
      env.NODE_ENV !== 'production' ||
      env.NFSE_ENVIRONMENT !== 'production'
    ) {
      throw new ConfigurationError(
        'Production issuance requires NODE_ENV=production and NFSE_ENVIRONMENT=production',
      );
    }

    if (
      !env.NFSE_CERTIFICATE_PATH ||
      !env.NFSE_CERTIFICATE_PASSWORD ||
      !issuer ||
      !env.NFSE_DPS_XSD_PATH
    ) {
      throw new ConfigurationError(
        'Production issuance requires an A1 certificate, issuer profile and a pinned DPS XSD',
      );
    }

    if (
      layoutForSchemaPath(env.NFSE_DPS_XSD_PATH) !==
      PRODUCTION_102_LAYOUT_PROFILE
    ) {
      throw new ConfigurationError(
        'Production issuance requires the official DPS v1.02 production schema',
      );
    }
  }

  return {
    mode,
    local,
    http: {
      nodeEnv: env.NODE_ENV,
      port: env.API_PORT,
      host: env.API_HOST,
      corsOrigins: env.CORS_ORIGINS.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
      logLevel: env.LOG_LEVEL,
      swaggerEnabled: env.SWAGGER_ENABLED === 'true',
      bodyLimitBytes: env.BODY_LIMIT_BYTES,
    },
    database: { url: env.DATABASE_URL },
    nfse: {
      environment: env.NFSE_ENVIRONMENT,
      sefinBaseUrl: resolveOfficialUrl({
        environment: env.NFSE_ENVIRONMENT,
        service: 'sefin',
        override: env.NFSE_SEFIN_BASE_URL,
      }),
      parametersBaseUrl: resolveOfficialUrl({
        environment: env.NFSE_ENVIRONMENT,
        service: 'parameters',
        override: env.NFSE_PARAMETERS_BASE_URL,
      }),
      timeoutMs: env.NFSE_HTTP_TIMEOUT_MS,
      maxResponseBytes: env.NFSE_MAX_RESPONSE_BYTES,
      issuer,
      certificate: certificateSettings(env),
      dpsSchemaPath: env.NFSE_DPS_XSD_PATH ?? null,
      productionIssuanceEnabled:
        env.NFSE_PRODUCTION_ISSUANCE_ENABLED === 'true',
    },
    apiKeys,
  };
}

function certificateSettings(
  env: ParsedEnvironment,
): CertificateSettings | null {
  const path = env.NFSE_CERTIFICATE_PATH;
  const password = env.NFSE_CERTIFICATE_PASSWORD;

  if (!path && !password) return null;

  if (!path || !password) {
    throw new ConfigurationError(
      'NFSE_CERTIFICATE_PATH and NFSE_CERTIFICATE_PASSWORD must be set together',
    );
  }

  return { path, password };
}

function issuerSettings(env: ParsedEnvironment): IssuerProfile | null {
  const related = [
    env.NFSE_ISSUER_DOCUMENT,
    env.NFSE_ISSUER_MUNICIPALITY_CODE,
    env.NFSE_ISSUER_SIMPLE_NATIONAL_OPTION,
    env.NFSE_ISSUER_SPECIAL_REGIME,
    env.NFSE_ISSUER_MUNICIPAL_REGISTRATION,
    env.NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME,
    env.NFSE_CERTIFICATE_PATH,
    env.NFSE_CERTIFICATE_PASSWORD,
  ];
  if (!related.some(Boolean)) return null;

  const validation = validateIssuerProfile({
    document: env.NFSE_ISSUER_DOCUMENT,
    municipalityCode: env.NFSE_ISSUER_MUNICIPALITY_CODE,
    municipalRegistration: env.NFSE_ISSUER_MUNICIPAL_REGISTRATION,
    simpleNationalOption: env.NFSE_ISSUER_SIMPLE_NATIONAL_OPTION,
    specialRegime: env.NFSE_ISSUER_SPECIAL_REGIME,
    simpleNationalTaxRegime: env.NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME,
  });
  if (validation.problem !== null) {
    throw new ConfigurationError(validation.problem);
  }
  return validation.profile;
}
