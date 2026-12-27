import type { ScryptOptions } from 'node:crypto';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt,
} from 'node:crypto';

import { DomainError } from '../errors/domain-error';
import { isNativeError } from '../errors/native-error';

export const ARCHIVE_ERROR = {
  WEAK_PASSWORD: 'backup_password_too_short',
  CANNOT_OPEN: 'backup_cannot_open',
  CORRUPTED: 'backup_corrupted',
  UNSUPPORTED: 'backup_unsupported_format',
} as const;

export type ArchiveErrorCode =
  (typeof ARCHIVE_ERROR)[keyof typeof ARCHIVE_ERROR];

export class ArchiveError extends DomainError<ArchiveErrorCode> {
  constructor(code: ArchiveErrorCode) {
    super(code);
  }
}

export const ARCHIVE_FORMAT_VERSION = 1;
export const MIN_BACKUP_PASSWORD_LENGTH = 12;

export interface ArchiveFile {
  name: string;
  data: Buffer;
}

export interface ArchiveMeta {
  formatVersion: number;
  createdAt: string;
  appliedMigrations: number;
}

interface ManifestEntry {
  name: string;
  size: number;
  sha256: string;
}

interface Manifest extends ArchiveMeta {
  files: ManifestEntry[];
}

export interface OpenedArchive {
  meta: ArchiveMeta;
  files: Map<string, Buffer>;
}

const MAGIC = Buffer.from('MENOTA-MANUAL-BACKUP-1\n', 'ascii');
const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const UINT32_BYTES = 4;
const KDF_FIELDS = 3;
const KDF_COST = 2 ** 15;
const KDF_BLOCK_SIZE = 8;
const KDF_PARALLELISM = 1;
const KDF_MAX_MEMORY = 128 * 1024 * 1024;
const MAX_KDF_COST = 2 ** 20;
const HEADER_BYTES =
  MAGIC.length + KDF_FIELDS * UINT32_BYTES + SALT_BYTES + IV_BYTES;

function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function deriveKey(
  password: string,
  salt: Buffer,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password,
      salt,
      KEY_BYTES,
      { ...options, maxmem: KDF_MAX_MEMORY },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export function packArchive(
  meta: ArchiveMeta,
  files: readonly ArchiveFile[],
): Buffer {
  const manifest: Manifest = {
    ...meta,
    files: files.map((file) => ({
      name: file.name,
      size: file.data.length,
      sha256: sha256(file.data),
    })),
  };
  const header = Buffer.from(JSON.stringify(manifest), 'utf8');
  const length = Buffer.alloc(UINT32_BYTES);
  length.writeUInt32BE(header.length);
  return Buffer.concat([length, header, ...files.map((file) => file.data)]);
}

function isManifest(value: unknown): value is Manifest {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.formatVersion === 'number' &&
    typeof candidate.createdAt === 'string' &&
    typeof candidate.appliedMigrations === 'number' &&
    Array.isArray(candidate.files) &&
    candidate.files.every(
      (entry: unknown) =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as ManifestEntry).name === 'string' &&
        Number.isSafeInteger((entry as ManifestEntry).size) &&
        typeof (entry as ManifestEntry).sha256 === 'string',
    )
  );
}

export function unpackArchive(plain: Buffer): OpenedArchive {
  if (plain.length < UINT32_BYTES)
    throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);
  const headerLength = plain.readUInt32BE(0);
  const bodyStart = UINT32_BYTES + headerLength;
  if (bodyStart > plain.length) throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);

  let manifest: unknown;
  try {
    manifest = JSON.parse(
      plain.subarray(UINT32_BYTES, bodyStart).toString('utf8'),
    );
  } catch {
    throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);
  }
  if (!isManifest(manifest)) throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);
  if (manifest.formatVersion !== ARCHIVE_FORMAT_VERSION) {
    throw new ArchiveError(ARCHIVE_ERROR.UNSUPPORTED);
  }

  const files = new Map<string, Buffer>();
  let offset = bodyStart;
  for (const entry of manifest.files) {
    const data = plain.subarray(offset, offset + entry.size);
    if (data.length !== entry.size || sha256(data) !== entry.sha256) {
      throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);
    }
    files.set(entry.name, data);
    offset += entry.size;
  }
  if (offset !== plain.length) throw new ArchiveError(ARCHIVE_ERROR.CORRUPTED);

  const { files: _entries, ...meta } = manifest;
  return { meta, files };
}

export async function sealArchive(
  plain: Buffer,
  password: string,
): Promise<Buffer> {
  if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    throw new ArchiveError(ARCHIVE_ERROR.WEAK_PASSWORD);
  }
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const params = Buffer.alloc(KDF_FIELDS * UINT32_BYTES);
  params.writeUInt32BE(KDF_COST, 0);
  params.writeUInt32BE(KDF_BLOCK_SIZE, UINT32_BYTES);
  params.writeUInt32BE(KDF_PARALLELISM, 2 * UINT32_BYTES);
  const header = Buffer.concat([MAGIC, params, salt, iv]);

  const key = await deriveKey(password, salt, {
    N: KDF_COST,
    r: KDF_BLOCK_SIZE,
    p: KDF_PARALLELISM,
  });
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(header);
  return Buffer.concat([
    header,
    cipher.update(plain),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

export async function openArchive(
  sealed: Buffer,
  password: string,
): Promise<Buffer> {
  if (
    sealed.length < HEADER_BYTES + TAG_BYTES ||
    !sealed.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new ArchiveError(ARCHIVE_ERROR.UNSUPPORTED);
  }
  const paramsStart = MAGIC.length;
  const cost = sealed.readUInt32BE(paramsStart);
  const blockSize = sealed.readUInt32BE(paramsStart + UINT32_BYTES);
  const parallelism = sealed.readUInt32BE(paramsStart + 2 * UINT32_BYTES);
  if (
    cost > MAX_KDF_COST ||
    blockSize !== KDF_BLOCK_SIZE ||
    parallelism !== KDF_PARALLELISM
  ) {
    throw new ArchiveError(ARCHIVE_ERROR.UNSUPPORTED);
  }
  const saltStart = paramsStart + KDF_FIELDS * UINT32_BYTES;
  const salt = sealed.subarray(saltStart, saltStart + SALT_BYTES);
  const iv = sealed.subarray(saltStart + SALT_BYTES, HEADER_BYTES);

  try {
    const key = await deriveKey(password, salt, {
      N: cost,
      r: blockSize,
      p: parallelism,
    });
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(sealed.subarray(0, HEADER_BYTES));
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
    return Buffer.concat([
      decipher.update(sealed.subarray(HEADER_BYTES, sealed.length - TAG_BYTES)),
      decipher.final(),
    ]);
  } catch (error) {
    if (isNativeError(error)) throw new ArchiveError(ARCHIVE_ERROR.CANNOT_OPEN);
    throw error;
  }
}
