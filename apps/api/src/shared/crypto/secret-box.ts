import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { DomainError } from '../errors/domain-error';
import { isNativeError } from '../errors/native-error';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FORMAT = 'v1';
const SEPARATOR = '.';
const SEALED_PARTS = 4;

export const SECRET_BOX_ERROR = {
  INVALID_KEY: 'secret_box_invalid_key',
  CANNOT_OPEN: 'secret_box_cannot_open',
} as const;

export type SecretBoxErrorCode =
  (typeof SECRET_BOX_ERROR)[keyof typeof SECRET_BOX_ERROR];

export class SecretBoxError extends DomainError<SecretBoxErrorCode> {
  constructor(code: SecretBoxErrorCode) {
    super(code);
  }
}

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) {
    throw new SecretBoxError(SECRET_BOX_ERROR.INVALID_KEY);
  }
}

export function seal(
  plaintext: string,
  key: Buffer,
  context: string,
  iv: Buffer = randomBytes(IV_BYTES),
): string {
  assertKey(key);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return [FORMAT, iv, cipher.getAuthTag(), ciphertext]
    .map((part) =>
      typeof part === 'string' ? part : part.toString('base64url'),
    )
    .join(SEPARATOR);
}

export function open(sealed: string, key: Buffer, context: string): string {
  assertKey(key);
  const parts = sealed.split(SEPARATOR);
  if (parts.length !== SEALED_PARTS || parts[0] !== FORMAT) {
    throw new SecretBoxError(SECRET_BOX_ERROR.CANNOT_OPEN);
  }

  const [, iv, tag, ciphertext] = parts.map((part) =>
    Buffer.from(part, 'base64url'),
  );
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new SecretBoxError(SECRET_BOX_ERROR.CANNOT_OPEN);
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  } catch (error) {
    if (isNativeError(error)) {
      throw new SecretBoxError(SECRET_BOX_ERROR.CANNOT_OPEN);
    }
    throw error;
  }
}
