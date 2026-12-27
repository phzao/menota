import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { open as openFile, readFile } from 'node:fs/promises';
import type { Readable } from 'node:stream';

import { SECRET_BOX_ERROR, SecretBoxError } from '@shared/crypto/secret-box';
import { isNativeError } from '@shared/errors/native-error';

const ALGORITHM = 'aes-256-gcm';
const MAGIC = Buffer.from('MENOTA-BACKUP-1\n', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FILE_MODE = 0o600;
const KEY_BYTES = 32;

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) {
    throw new SecretBoxError(SECRET_BOX_ERROR.INVALID_KEY);
  }
}

export async function writeEncryptedFile(
  source: Readable,
  path: string,
  key: Buffer,
): Promise<void> {
  assertKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(MAGIC);
  const file = await openFile(path, 'wx', FILE_MODE);

  try {
    await file.write(Buffer.concat([MAGIC, iv]));
    for await (const chunk of source) {
      await file.write(cipher.update(chunk as Buffer));
    }
    await file.write(cipher.final());
    await file.write(cipher.getAuthTag());
    await file.sync();
  } finally {
    await file.close();
  }
}

export async function readEncryptedFile(
  path: string,
  key: Buffer,
): Promise<Buffer> {
  assertKey(key);
  const content = await readFile(path);
  const headerEnd = MAGIC.length + IV_BYTES;
  if (
    content.length < headerEnd + TAG_BYTES ||
    !content.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new SecretBoxError(SECRET_BOX_ERROR.CANNOT_OPEN);
  }

  try {
    const decipher = createDecipheriv(
      ALGORITHM,
      key,
      content.subarray(MAGIC.length, headerEnd),
    );
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(content.subarray(content.length - TAG_BYTES));
    return Buffer.concat([
      decipher.update(content.subarray(headerEnd, content.length - TAG_BYTES)),
      decipher.final(),
    ]);
  } catch (error) {
    if (isNativeError(error)) {
      throw new SecretBoxError(SECRET_BOX_ERROR.CANNOT_OPEN);
    }
    throw error;
  }
}
