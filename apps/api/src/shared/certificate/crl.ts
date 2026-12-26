import type { X509Certificate } from 'node:crypto';
import { verify } from 'node:crypto';

import { extensionValue, requiredElement } from './certificate-extensions';
import type { DerElement } from './der-reader';
import {
  DER_TAG,
  derChildren,
  derElement,
  DerError,
  derOid,
} from './der-reader';

const CRL_DISTRIBUTION_POINTS_OID = '2.5.29.31';
const SIGNATURE_HASH_BY_OID: ReadonlyMap<string, string> = new Map([
  ['1.2.840.113549.1.1.5', 'sha1'],
  ['1.2.840.113549.1.1.11', 'sha256'],
  ['1.2.840.113549.1.1.12', 'sha384'],
  ['1.2.840.113549.1.1.13', 'sha512'],
  ['1.2.840.10045.4.3.2', 'sha256'],
  ['1.2.840.10045.4.3.3', 'sha384'],
  ['1.2.840.10045.4.3.4', 'sha512'],
]);
const HTTP_URL = /^https?:\/\//i;
const PEM_CRL = /-----BEGIN X509 CRL-----([\s\S]*?)-----END X509 CRL-----/;
const UTC_TIME = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/;
const GENERALIZED_TIME = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/;
const UTC_CENTURY_PIVOT = 50;
const PREVIOUS_CENTURY = 1900;
const CURRENT_CENTURY = 2000;
const MONTH_OFFSET = 1;
const BIT_STRING_PADDING_BYTES = 1;
const LEADING_ZEROS = /^0+(?=.)/;
const MIN_REVOKED_ENTRY_PARTS = 2;

export interface CertificateRevocationList {
  thisUpdate: Date;
  nextUpdate: Date | null;
  revokedSerials: ReadonlySet<string>;
  signedBytes: Buffer;
  signatureHash: string;
  signature: Buffer;
}

export function normalizeSerial(hex: string): string {
  return hex.toUpperCase().replace(LEADING_ZEROS, '');
}

function derTime(buffer: Buffer, field: DerElement): Date {
  const text = buffer.subarray(field.start, field.end).toString('ascii');
  const utc = field.tag === DER_TAG.UTC_TIME ? UTC_TIME.exec(text) : null;
  const generalized =
    field.tag === DER_TAG.GENERALIZED_TIME ? GENERALIZED_TIME.exec(text) : null;

  let parts: number[];
  if (utc) {
    const [, yy, ...rest] = utc;
    const shortYear = Number(yy);
    const century =
      shortYear >= UTC_CENTURY_PIVOT ? PREVIOUS_CENTURY : CURRENT_CENTURY;
    parts = [century + shortYear, ...rest.map(Number)];
  } else if (generalized) {
    parts = generalized.slice(1).map(Number);
  } else {
    throw new DerError();
  }

  const [year, month, day, hour, minute, second] = parts;
  return new Date(
    Date.UTC(year, month - MONTH_OFFSET, day, hour, minute, second),
  );
}

function isTime(field: DerElement | undefined): field is DerElement {
  return (
    field?.tag === DER_TAG.UTC_TIME || field?.tag === DER_TAG.GENERALIZED_TIME
  );
}

function revokedSerials(
  buffer: Buffer,
  list: DerElement | undefined,
): Set<string> {
  const serials = new Set<string>();
  if (list?.tag !== DER_TAG.SEQUENCE) return serials;

  for (const entry of derChildren(buffer, list)) {
    const parts = derChildren(buffer, entry);
    if (parts.length < MIN_REVOKED_ENTRY_PARTS) throw new DerError();
    const serial = requiredElement(parts[0]);
    if (serial.tag !== DER_TAG.INTEGER) throw new DerError();
    serials.add(
      normalizeSerial(
        buffer.subarray(serial.start, serial.end).toString('hex'),
      ),
    );
  }
  return serials;
}

export function crlBytes(source: Buffer): Buffer {
  const pem = PEM_CRL.exec(source.toString('latin1'));
  return pem ? Buffer.from(pem[1].replace(/\s+/g, ''), 'base64') : source;
}

export function parseCrl(source: Buffer): CertificateRevocationList {
  const raw = crlBytes(source);
  const root = derElement(raw, 0, raw.length);
  const [tbs, algorithm, signatureValue] = derChildren(raw, root);
  if (
    tbs?.tag !== DER_TAG.SEQUENCE ||
    algorithm?.tag !== DER_TAG.SEQUENCE ||
    signatureValue?.tag !== DER_TAG.BIT_STRING
  ) {
    throw new DerError();
  }

  const signatureHash = SIGNATURE_HASH_BY_OID.get(
    derOid(raw, requiredElement(derChildren(raw, algorithm)[0])),
  );
  if (!signatureHash) throw new DerError();

  const fields = derChildren(raw, tbs);
  const timeIndex = fields.findIndex(isTime);
  if (timeIndex < 0) throw new DerError();
  const thisUpdate = derTime(raw, requiredElement(fields[timeIndex]));
  const next = fields[timeIndex + 1];
  const nextUpdate = isTime(next) ? derTime(raw, next) : null;
  const listIndex = timeIndex + (nextUpdate ? 2 : 1);

  return {
    thisUpdate,
    nextUpdate,
    revokedSerials: revokedSerials(raw, fields[listIndex]),
    signedBytes: raw.subarray(tbs.offset, tbs.end),
    signatureHash,
    signature: raw.subarray(
      signatureValue.start + BIT_STRING_PADDING_BYTES,
      signatureValue.end,
    ),
  };
}

export function isSignedBy(
  crl: CertificateRevocationList,
  issuer: X509Certificate,
): boolean {
  return verify(
    crl.signatureHash,
    crl.signedBytes,
    issuer.publicKey,
    crl.signature,
  );
}

export function isCurrent(crl: CertificateRevocationList, at: Date): boolean {
  const time = at.getTime();
  return (
    crl.thisUpdate.getTime() <= time &&
    crl.nextUpdate !== null &&
    time < crl.nextUpdate.getTime()
  );
}

export function isRevoked(
  crl: CertificateRevocationList,
  certificate: X509Certificate,
): boolean {
  return crl.revokedSerials.has(normalizeSerial(certificate.serialNumber));
}

function uris(buffer: Buffer, names: DerElement): string[] {
  return derChildren(buffer, names)
    .filter((name) => name.tag === DER_TAG.CONTEXT_PRIMITIVE_6)
    .map((name) => buffer.subarray(name.start, name.end).toString('ascii'));
}

export function crlDistributionUrls(certificate: X509Certificate): string[] {
  try {
    const points = extensionValue(certificate, CRL_DISTRIBUTION_POINTS_OID);
    if (!points) return [];

    const raw = certificate.raw;
    const urls: string[] = [];
    for (const point of derChildren(raw, points)) {
      const name = derChildren(raw, point).find(
        (item) => item.tag === DER_TAG.CONTEXT_0,
      );
      if (!name) continue;
      for (const kind of derChildren(raw, name)) {
        if (kind.tag === DER_TAG.CONTEXT_0) urls.push(...uris(raw, kind));
      }
    }
    return urls.filter((url) => HTTP_URL.test(url));
  } catch (error) {
    if (error instanceof DerError) return [];
    throw error;
  }
}
