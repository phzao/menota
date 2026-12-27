import { isUtf8 } from 'node:buffer';

import { gunzipBase64 } from '@shared/compression/gzip-base64';
import { isSuccessStatus } from '@shared/http/http-status';
import type { GovernmentResponse } from '@shared/sefin/government-response';
import { isRecord } from '@shared/sefin/government-response';
import {
  findElements,
  NFSE_NAMESPACE,
  parseXml,
  XmlParseError,
} from '@shared/xml/safe-xml';

import { confirmedCancellationId } from './cancellation-xml';
import { EVENT_TYPE } from './events.types';

const MAX_ENCODED_SIZE = 2_097_152;
const MAX_XML_BYTES = 1_048_576;
const SINGLE_ELEMENT = 1;
const EVENT_ROOT = 'evento';
const EVENT_INFO = 'infEvento';
const ACCESS_KEY_ELEMENT = 'chNFSe';
const ENCODED_EVENT_FIELDS = ['eventoXmlGZipB64', 'EventoXmlGZipB64'] as const;
const EVENT_LIST_FIELDS = ['eventos', 'Eventos'] as const;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const GZIP_BASE64_PREFIX = 'H4sI';
const XML_LIMITS = {
  maxEncodedLength: MAX_ENCODED_SIZE,
  maxDecodedBytes: MAX_XML_BYTES,
};

function readLookupFile(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_ENCODED_SIZE) return null;

  const text = value.trim();
  if (text.startsWith('<')) return text;

  const encoded = text.replace(/\s/g, '');
  if (encoded.startsWith(GZIP_BASE64_PREFIX)) {
    return gunzipBase64(encoded, XML_LIMITS);
  }

  if (!BASE64_PATTERN.test(encoded)) return null;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MAX_XML_BYTES || !isUtf8(bytes)) return null;
  const decoded = bytes.toString('utf8').trim();
  if (decoded.startsWith('<')) return decoded;

  // SEFIN may wrap the gzip base64 string in another base64 layer.
  if (!decoded.startsWith(GZIP_BASE64_PREFIX)) return null;
  return gunzipBase64(decoded.replace(/\s/g, ''), XML_LIMITS);
}

function readEventXml(body: unknown): string | null {
  if (!isRecord(body)) return null;

  const encoded =
    body[ENCODED_EVENT_FIELDS[0]] ?? body[ENCODED_EVENT_FIELDS[1]];

  return encoded === undefined
    ? readLookupFile(body.arquivoXml)
    : gunzipBase64(encoded, XML_LIMITS);
}

function isConfirmedCancellationXml(xml: string, accessKey: string): boolean {
  const document = parseXml(xml, MAX_XML_BYTES);
  const root = document.documentElement;
  const isEventRoot =
    root !== null &&
    root.localName === EVENT_ROOT &&
    root.namespaceURI === NFSE_NAMESPACE;
  if (!isEventRoot) return false;

  const info = findElements(document, NFSE_NAMESPACE, EVENT_INFO);
  const hasExpectedId =
    info.length === SINGLE_ELEMENT &&
    info[0].getAttribute('Id') === confirmedCancellationId(accessKey);
  if (!hasExpectedId) return false;

  const keys = findElements(document, NFSE_NAMESPACE, ACCESS_KEY_ELEMENT);
  const hasExpectedKey =
    keys.length === SINGLE_ELEMENT && keys[0].textContent === accessKey;
  if (!hasExpectedKey) return false;

  const cancellations = findElements(
    document,
    NFSE_NAMESPACE,
    `e${EVENT_TYPE.CANCELLATION}`,
  );
  return cancellations.length === SINGLE_ELEMENT;
}

export function confirmedCancellation(
  body: unknown,
  accessKey: string,
): string | null {
  const xml = readEventXml(body);
  if (!xml) return null;

  try {
    return isConfirmedCancellationXml(xml, accessKey) ? xml : null;
  } catch (error) {
    if (error instanceof XmlParseError) return null;
    throw error;
  }
}

export function isUsableEventResponse(response: GovernmentResponse): boolean {
  return isSuccessStatus(response.status) && !response.malformed;
}

// Proof of a cancellation in the answer of a lookup, or null without it.
export function cancellationFromLookup(
  response: GovernmentResponse,
  accessKey: string,
): string | null {
  return isUsableEventResponse(response)
    ? confirmedCancellationLookup(response.body, accessKey)
    : null;
}

export function confirmedCancellationLookup(
  body: unknown,
  accessKey: string,
): string | null {
  const direct = confirmedCancellation(body, accessKey);
  if (direct || !isRecord(body)) return direct;

  for (const field of EVENT_LIST_FIELDS) {
    const events = body[field];
    if (!Array.isArray(events)) continue;

    for (const event of events) {
      const xml = confirmedCancellation(event, accessKey);
      if (xml) return xml;
    }
  }

  return null;
}
