import { createPrivateKey, X509Certificate } from 'node:crypto';

import { extensionValue } from './certificate-extensions';
import { DER_TAG, DerError } from './der-reader';

export const CERTIFICATE_POLICY = {
  EXPIRY_WARNING_DAYS: 30,
  MAX_CHAIN_DEPTH: 8,
} as const;

const MS_PER_DAY = 86_400_000;
const KEY_USAGE_OID = '2.5.29.15';
const CLIENT_AUTH_OID = '1.3.6.1.5.5.7.3.2';
const ANY_EXTENDED_KEY_USAGE_OID = '2.5.29.37.0';
const DIGITAL_SIGNATURE_BIT = 0x80;
const BIT_STRING_FIRST_FLAGS_OFFSET = 1;

export interface CertificatePair {
  leaf: X509Certificate;
  others: readonly X509Certificate[];
}

export interface TrustAnchors {
  roots: readonly X509Certificate[];
  intermediates: readonly X509Certificate[];
}

export function pairWithPrivateKey(
  privateKeyPem: string,
  certificatePems: readonly string[],
): CertificatePair | null {
  const privateKey = createPrivateKey(privateKeyPem);
  const certificates = certificatePems.map((pem) => new X509Certificate(pem));
  const leaf = certificates.find((certificate) =>
    certificate.checkPrivateKey(privateKey),
  );
  if (!leaf) return null;
  return {
    leaf,
    others: certificates.filter((certificate) => certificate !== leaf),
  };
}

function allowsDigitalSignature(certificate: X509Certificate): boolean {
  const keyUsage = extensionValue(certificate, KEY_USAGE_OID);
  if (!keyUsage) return true;
  if (keyUsage.tag !== DER_TAG.BIT_STRING) throw new DerError();

  const flagsIndex = keyUsage.start + BIT_STRING_FIRST_FLAGS_OFFSET;
  if (flagsIndex >= keyUsage.end) return false;
  return (certificate.raw[flagsIndex] & DIGITAL_SIGNATURE_BIT) !== 0;
}

function allowsClientAuthentication(certificate: X509Certificate): boolean {
  const extendedUsages = certificate.keyUsage;
  if (!extendedUsages || extendedUsages.length === 0) return true;
  return (
    extendedUsages.includes(CLIENT_AUTH_OID) ||
    extendedUsages.includes(ANY_EXTENDED_KEY_USAGE_OID)
  );
}

export function allowsSigningAndClientAuth(
  certificate: X509Certificate,
): boolean {
  try {
    return (
      allowsDigitalSignature(certificate) &&
      allowsClientAuthentication(certificate)
    );
  } catch (error) {
    if (error instanceof DerError) return false;
    throw error;
  }
}

export function isValidAt(certificate: X509Certificate, at: Date): boolean {
  const time = at.getTime();
  return (
    new Date(certificate.validFrom).getTime() <= time &&
    time <= new Date(certificate.validTo).getTime()
  );
}

export function expiresWithin(
  certificate: Pick<X509Certificate, 'validTo'>,
  at: Date,
  days: number = CERTIFICATE_POLICY.EXPIRY_WARNING_DAYS,
): boolean {
  const remaining = new Date(certificate.validTo).getTime() - at.getTime();
  return remaining < days * MS_PER_DAY;
}

function issuedBy(
  certificate: X509Certificate,
  issuer: X509Certificate,
  at: Date,
): boolean {
  return (
    issuer.ca &&
    isValidAt(issuer, at) &&
    certificate.checkIssued(issuer) &&
    certificate.verify(issuer.publicKey)
  );
}

export function chainToRoot(
  leaf: X509Certificate,
  candidates: readonly X509Certificate[],
  anchors: TrustAnchors,
  at: Date,
): X509Certificate[] | null {
  const intermediates = [...candidates, ...anchors.intermediates];
  const path = [leaf];
  let current = leaf;

  for (let depth = 0; depth < CERTIFICATE_POLICY.MAX_CHAIN_DEPTH; depth += 1) {
    const root = anchors.roots.find((anchor) => issuedBy(current, anchor, at));
    if (root) return [...path, root];

    const next = intermediates.find(
      (candidate) =>
        candidate.fingerprint256 !== current.fingerprint256 &&
        issuedBy(current, candidate, at),
    );
    if (!next) return null;
    path.push(next);
    current = next;
  }

  return null;
}

export function chainReachesRoot(
  leaf: X509Certificate,
  candidates: readonly X509Certificate[],
  anchors: TrustAnchors,
  at: Date,
): boolean {
  return chainToRoot(leaf, candidates, anchors, at) !== null;
}
