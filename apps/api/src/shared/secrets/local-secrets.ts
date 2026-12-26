import { z } from 'zod';

export const LOCAL_SECRETS_FILE = 'secrets.json';
export const LOCAL_SECRETS_FORMAT_VERSION = 1;
export const API_KEY_SECRET_BYTES = 32;
export const ENCRYPTION_KEY_BYTES = 32;
export const SECRET_VERSION_PREFIX = 'v';
const FIRST_SECRET_VERSION = 1;
const SECRET_VERSION_PATTERN = /^v(\d+)$/;
const BASE64_URL = /^[A-Za-z0-9_-]+$/;
const MIN_API_KEY_SECRET_LENGTH = 32;

export type RandomBytes = (size: number) => Buffer;

export const localSecretsSchema = z.strictObject({
  version: z.literal(LOCAL_SECRETS_FORMAT_VERSION),
  apiKeySecrets: z.record(
    z.string().regex(SECRET_VERSION_PATTERN),
    z.string().regex(BASE64_URL).min(MIN_API_KEY_SECRET_LENGTH),
  ),
  activeKeyVersion: z.string().regex(SECRET_VERSION_PATTERN),
  encryptionKey: z.string().regex(BASE64_URL),
});

export type LocalSecrets = z.infer<typeof localSecretsSchema>;

export interface ApiKeySecretSet {
  secrets: Readonly<Record<string, string>>;
  activeVersion: string;
}

function randomSecret(random: RandomBytes, size: number): string {
  return random(size).toString('base64url');
}

function versionNumber(version: string): number {
  return Number(SECRET_VERSION_PATTERN.exec(version)?.[1] ?? 0);
}

export function nextSecretVersion(existing: readonly string[]): string {
  const highest = existing.reduce(
    (max, version) => Math.max(max, versionNumber(version)),
    FIRST_SECRET_VERSION - 1,
  );
  return `${SECRET_VERSION_PREFIX}${highest + 1}`;
}

export function rotateApiKeySecrets(
  current: ApiKeySecretSet,
  random: RandomBytes,
): ApiKeySecretSet {
  const version = nextSecretVersion(Object.keys(current.secrets));
  return {
    secrets: {
      ...current.secrets,
      [version]: randomSecret(random, API_KEY_SECRET_BYTES),
    },
    activeVersion: version,
  };
}

export function generateLocalSecrets(random: RandomBytes): LocalSecrets {
  const apiKeys = rotateApiKeySecrets(
    { secrets: {}, activeVersion: '' },
    random,
  );
  return {
    version: LOCAL_SECRETS_FORMAT_VERSION,
    apiKeySecrets: { ...apiKeys.secrets },
    activeKeyVersion: apiKeys.activeVersion,
    encryptionKey: randomSecret(random, ENCRYPTION_KEY_BYTES),
  };
}

export function parseLocalSecrets(text: string): LocalSecrets | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }

  const parsed = localSecretsSchema.safeParse(json);
  if (!parsed.success) return null;

  const secrets = parsed.data;
  const key = Buffer.from(secrets.encryptionKey, 'base64url');
  const activeExists = Boolean(secrets.apiKeySecrets[secrets.activeKeyVersion]);
  return activeExists && key.length === ENCRYPTION_KEY_BYTES ? secrets : null;
}

export function encryptionKeyOf(secrets: LocalSecrets): Buffer {
  return Buffer.from(secrets.encryptionKey, 'base64url');
}
