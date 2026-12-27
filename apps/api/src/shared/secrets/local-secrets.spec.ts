import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ENCRYPTION_KEY_BYTES,
  generateLocalSecrets,
  LOCAL_SECRETS_FILE,
  nextSecretVersion,
  parseLocalSecrets,
  rotateApiKeySecrets,
} from './local-secrets';
import { ensureLocalSecrets } from './local-secrets-store';

const OWNER_ONLY = 0o600;
const PERMISSION_BITS = 0o777;

function counterRandom(): (size: number) => Buffer {
  let next = 0;
  return (size) => {
    next += 1;
    return Buffer.alloc(size, next);
  };
}

describe('local secrets', () => {
  it('generates an HMAC secret version and a 256-bit encryption key', () => {
    const secrets = generateLocalSecrets(counterRandom());

    expect(secrets.activeKeyVersion).toBe('v1');
    expect(Object.keys(secrets.apiKeySecrets)).toEqual(['v1']);
    expect(Buffer.from(secrets.encryptionKey, 'base64url')).toHaveLength(
      ENCRYPTION_KEY_BYTES,
    );
  });

  it('rotates to a new version and keeps the previous ones', () => {
    const rotated = rotateApiKeySecrets(
      {
        secrets: { v1: 'a'.repeat(43), v3: 'b'.repeat(43) },
        activeVersion: 'v3',
      },
      counterRandom(),
    );

    expect(rotated.activeVersion).toBe('v4');
    expect(Object.keys(rotated.secrets).sort()).toEqual(['v1', 'v3', 'v4']);
  });

  it('numbers versions after the highest one', () => {
    expect(nextSecretVersion([])).toBe('v1');
    expect(nextSecretVersion(['v2', 'v10'])).toBe('v11');
  });

  it('rejects files that are not complete secrets', () => {
    const valid = generateLocalSecrets(counterRandom());

    expect(parseLocalSecrets(JSON.stringify(valid))).toEqual(valid);
    expect(parseLocalSecrets('{')).toBeNull();
    expect(
      parseLocalSecrets(JSON.stringify({ ...valid, activeKeyVersion: 'v9' })),
    ).toBeNull();
    expect(
      parseLocalSecrets(JSON.stringify({ ...valid, encryptionKey: 'short' })),
    ).toBeNull();
  });
});

describe('ensureLocalSecrets', () => {
  let directory: string;

  beforeEach(() => {
    directory = join(
      mkdtempSync(join(tmpdir(), 'me-nota-secrets-')),
      'secrets',
    );
  });

  afterEach(() => {
    rmSync(join(directory, '..'), { recursive: true, force: true });
  });

  it('creates the file once, readable only by its owner', async () => {
    const created = await ensureLocalSecrets(directory);
    const again = await ensureLocalSecrets(directory);
    const path = join(directory, LOCAL_SECRETS_FILE);

    expect(again).toEqual(created);
    expect(statSync(path).mode & PERMISSION_BITS).toBe(OWNER_ONLY);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(created);
  });

  it('refuses a secrets file other users can read', async () => {
    await ensureLocalSecrets(directory);
    chmodSync(join(directory, LOCAL_SECRETS_FILE), 0o644);

    await expect(ensureLocalSecrets(directory)).rejects.toThrow('chmod 600');
  });
});
