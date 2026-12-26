import type { X509Certificate } from 'node:crypto';

import { sha256Hex } from '../crypto/sha256';
import type {
  FederalDocument,
  FederalDocumentType,
} from '../fiscal/federal-document';
import { FEDERAL_DOCUMENT_TYPE } from '../fiscal/federal-document';

import type { DerElement } from './der-reader';
import {
  DER_TAG,
  derChildren,
  derElement,
  DerError,
  derOid,
  derText,
} from './der-reader';

const PRIVATE_KEY_PATTERN =
  /-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/;
const CERTIFICATE_PATTERN =
  /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;

export interface PemBlocks {
  privateKeyPem: string;
  certificatePems: readonly string[];
}

export function extractPemBlocks(output: string): PemBlocks | null {
  const privateKeyPem = PRIVATE_KEY_PATTERN.exec(output)?.[0];
  const certificatePems = output.match(CERTIFICATE_PATTERN) ?? [];
  if (!privateKeyPem || certificatePems.length === 0) return null;
  return { privateKeyPem, certificatePems };
}

const SUBJECT_SERIAL_NUMBER_OID = '2.5.4.5';
const SUBJECT_ALT_NAME_OID = '2.5.29.17';

const ICP_DOCUMENT_OID: ReadonlyMap<string, FederalDocumentType> = new Map([
  ['2.16.76.1.3.1', FEDERAL_DOCUMENT_TYPE.CPF],
  ['2.16.76.1.3.3', FEDERAL_DOCUMENT_TYPE.CNPJ],
]);

const DOCUMENT_LENGTH: Readonly<Record<FederalDocumentType, number>> = {
  cpf: 11,
  cnpj: 14,
};

const LEGACY_CPF_FIELD = /^\d{19,}$/;
const LEGACY_CPF_START = 8;
const LEGACY_CPF_END = 19;
const DOCUMENT_CHARACTERS = /^[0-9A-Z]+$/;
const ATTRIBUTE_PARTS = 2;
const OTHER_NAME_PARTS = 2;
const MIN_EXTENSION_PARTS = 2;
const SINGLE_VALUE = 1;
const VERSIONED_SUBJECT_INDEX = 5;
const UNVERSIONED_SUBJECT_INDEX = 4;

function documentValue(
  raw: string,
  type: FederalDocumentType,
  legacyField: boolean,
): string | null {
  const value = raw.trim();
  if (
    type === FEDERAL_DOCUMENT_TYPE.CPF &&
    legacyField &&
    LEGACY_CPF_FIELD.test(value)
  ) {
    return value.slice(LEGACY_CPF_START, LEGACY_CPF_END);
  }

  const fits =
    value.length === DOCUMENT_LENGTH[type] && DOCUMENT_CHARACTERS.test(value);
  return fits ? value : null;
}

function documentKey(document: FederalDocument): string {
  return `${document.type}:${document.value}`;
}

function serialNumberDocuments(
  buffer: Buffer,
  subject: DerElement,
): FederalDocument[] {
  const documents: FederalDocument[] = [];

  for (const rdn of derChildren(buffer, subject)) {
    for (const attribute of derChildren(buffer, rdn)) {
      const parts = derChildren(buffer, attribute);
      if (parts.length !== ATTRIBUTE_PARTS) continue;
      if (derOid(buffer, parts[0]) !== SUBJECT_SERIAL_NUMBER_OID) continue;

      const text = derText(buffer, parts[1]);
      if (!text) continue;

      for (const type of Object.values(FEDERAL_DOCUMENT_TYPE)) {
        const value = documentValue(text, type, false);
        if (value) documents.push({ type, value });
      }
    }
  }

  return documents;
}

function otherNameDocument(
  buffer: Buffer,
  name: DerElement,
): FederalDocument | null {
  const items = derChildren(buffer, name);
  if (items.length !== OTHER_NAME_PARTS) return null;

  const type = ICP_DOCUMENT_OID.get(derOid(buffer, items[0]));
  if (!type) return null;

  const wrapped = derChildren(buffer, items[1]);
  if (wrapped.length !== SINGLE_VALUE) return null;

  const text = derText(buffer, wrapped[0]);
  const value = text ? documentValue(text, type, true) : null;
  return value ? { type, value } : null;
}

function subjectAltNameDocuments(
  buffer: Buffer,
  extensions: DerElement,
): FederalDocument[] {
  const documents: FederalDocument[] = [];

  for (const extension of derChildren(buffer, extensions)) {
    const parts = derChildren(buffer, extension);
    if (parts.length < MIN_EXTENSION_PARTS) continue;
    if (derOid(buffer, parts[0]) !== SUBJECT_ALT_NAME_OID) continue;

    const octet = parts[parts.length - 1];
    if (octet.tag !== DER_TAG.OCTET_STRING) throw new DerError();

    const generalNames = derElement(buffer, octet.start, octet.end);
    for (const name of derChildren(buffer, generalNames)) {
      if (name.tag !== DER_TAG.CONTEXT_0) continue;

      const document = otherNameDocument(buffer, name);
      if (document) documents.push(document);
    }
  }

  return documents;
}

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new DerError();
  return value;
}

function holderDocuments(certificate: X509Certificate): FederalDocument[] {
  const raw = certificate.raw;
  const root = derElement(raw, 0, raw.length);
  const tbs = derChildren(raw, required(derChildren(raw, root)[0]));
  const isVersioned = required(tbs[0]).tag === DER_TAG.CONTEXT_0;
  const subject = required(
    tbs[isVersioned ? VERSIONED_SUBJECT_INDEX : UNVERSIONED_SUBJECT_INDEX],
  );
  const documents = serialNumberDocuments(raw, subject);

  const extensions = tbs.find((item) => item.tag === DER_TAG.CONTEXT_3);
  if (extensions) {
    const extensionSequence = required(derChildren(raw, extensions)[0]);
    documents.push(...subjectAltNameDocuments(raw, extensionSequence));
  }

  return documents;
}

export function certificateHolderMatches(
  certificate: X509Certificate,
  expected: FederalDocument,
): boolean {
  try {
    const unique = new Set(holderDocuments(certificate).map(documentKey));
    return unique.size === SINGLE_VALUE && unique.has(documentKey(expected));
  } catch (error) {
    if (error instanceof DerError) return false;
    throw error;
  }
}

export function certificateDigest(certificate: X509Certificate): string {
  return sha256Hex(certificate.raw);
}
