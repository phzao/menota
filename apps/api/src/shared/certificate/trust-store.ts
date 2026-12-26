import { X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { sha256Hex } from '../crypto/sha256';
import { hasErrorCode } from '../errors/error-code';

import { CERTIFICATE_ERROR, CertificateError } from './certificate.port';
import { TrustAnchors } from './certificate-checks';

export const ICP_TRUST_STORE = 'ICP_TRUST_STORE';
export const ICP_TRUST_DIRECTORY = resolve(
  __dirname,
  '../../../certs/icp-brasil',
);
export const TRUST_MANIFEST_FILE = 'trust.json';

export const TRUST_ROLE = {
  ROOT: 'root',
  INTERMEDIATE: 'intermediate',
} as const;

export type TrustRole = (typeof TRUST_ROLE)[keyof typeof TRUST_ROLE];

const SHA256_HEX = /^[0-9a-f]{64}$/;
const TRUST_FILE_NAME = /^[a-z0-9][a-z0-9._-]*\.crt$/;

const trustEntrySchema = z.strictObject({
  file: z.string().regex(TRUST_FILE_NAME),
  sha256: z.string().regex(SHA256_HEX),
  role: z.enum([TRUST_ROLE.ROOT, TRUST_ROLE.INTERMEDIATE]),
  subject: z.string(),
});

export const trustManifestSchema = z.strictObject({
  certificates: z.array(trustEntrySchema),
});

export type TrustEntry = z.infer<typeof trustEntrySchema>;
export type TrustManifest = z.infer<typeof trustManifestSchema>;

export interface TrustStore {
  anchors(): Promise<TrustAnchors>;
}

export function isSelfSigned(certificate: X509Certificate): boolean {
  return (
    certificate.checkIssued(certificate) &&
    certificate.verify(certificate.publicKey)
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new CertificateError(CERTIFICATE_ERROR.TRUST_STORE_INVALID);
    }
    throw error;
  }
}

export function parseTrustManifest(text: string): TrustManifest {
  const parsed = trustManifestSchema.safeParse(parseJson(text));
  if (!parsed.success) {
    throw new CertificateError(CERTIFICATE_ERROR.TRUST_STORE_INVALID);
  }
  return parsed.data;
}

export function trustedCertificate(
  entry: TrustEntry,
  bytes: Buffer,
): X509Certificate {
  if (sha256Hex(bytes) !== entry.sha256) {
    throw new CertificateError(CERTIFICATE_ERROR.TRUST_STORE_INVALID);
  }

  const certificate = new X509Certificate(bytes);
  const roleMatches =
    entry.role === TRUST_ROLE.ROOT
      ? isSelfSigned(certificate)
      : !isSelfSigned(certificate);
  if (!certificate.ca || !roleMatches) {
    throw new CertificateError(CERTIFICATE_ERROR.TRUST_STORE_INVALID);
  }
  return certificate;
}

export interface TrustedCertificate {
  role: TrustRole;
  certificate: X509Certificate;
}

const FILE_DIGEST_PREFIX_LENGTH = 16;
const SUBJECT_LINE_BREAK = /\n/g;

export function trustEntryFor(
  certificate: X509Certificate,
  role: TrustRole,
): { entry: TrustEntry; bytes: Buffer } {
  const bytes = Buffer.from(certificate.toString(), 'utf8');
  const sha256 = sha256Hex(bytes);
  const entry: TrustEntry = {
    file: `${role}-${sha256.slice(0, FILE_DIGEST_PREFIX_LENGTH)}.crt`,
    sha256,
    role,
    subject: certificate.subject.replace(SUBJECT_LINE_BREAK, ', '),
  };
  trustedCertificate(entry, bytes);
  return { entry, bytes };
}

export function withTrustEntry(
  manifest: TrustManifest,
  entry: TrustEntry,
): TrustManifest {
  if (manifest.certificates.some((item) => item.sha256 === entry.sha256)) {
    return manifest;
  }
  const certificates = [...manifest.certificates, entry].sort((left, right) =>
    left.file.localeCompare(right.file),
  );
  return { certificates };
}

export function toAnchors(
  trusted: readonly TrustedCertificate[],
): TrustAnchors {
  const ofRole = (role: TrustRole): X509Certificate[] =>
    trusted
      .filter((item) => item.role === role)
      .map((item) => item.certificate);

  return {
    roots: ofRole(TRUST_ROLE.ROOT),
    intermediates: ofRole(TRUST_ROLE.INTERMEDIATE),
  };
}

async function readTrustFile(path: string): Promise<Buffer> {
  try {
    return await readFile(path);
  } catch (error) {
    if (hasErrorCode(error)) {
      throw new CertificateError(CERTIFICATE_ERROR.TRUST_STORE_INVALID);
    }
    throw error;
  }
}

@Injectable()
export class FileTrustStore implements TrustStore {
  private loaded: Promise<TrustAnchors> | null = null;

  anchors(): Promise<TrustAnchors> {
    if (!this.loaded) {
      this.loaded = this.read(ICP_TRUST_DIRECTORY);
      this.loaded.catch(() => {
        this.loaded = null;
      });
    }
    return this.loaded;
  }

  private async read(directory: string): Promise<TrustAnchors> {
    const manifest = parseTrustManifest(
      (await readTrustFile(join(directory, TRUST_MANIFEST_FILE))).toString(
        'utf8',
      ),
    );
    const trusted = await Promise.all(
      manifest.certificates.map(async (entry) => ({
        role: entry.role,
        certificate: trustedCertificate(
          entry,
          await readTrustFile(join(directory, entry.file)),
        ),
      })),
    );
    return toAnchors(trusted);
  }
}
