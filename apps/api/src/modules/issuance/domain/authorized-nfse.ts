import type { Document } from '@xmldom/xmldom';

import { gunzipBase64 } from '@shared/compression/gzip-base64';
import {
  AUTHORIZED_NFSE_ID_PATTERN,
  AUTHORIZED_NFSE_ID_PREFIX,
  NFSE_ACCESS_KEY_PATTERN,
} from '@shared/fiscal/fiscal-codes';
import { isSuccessStatus } from '@shared/http/http-status';
import type { GovernmentResponse } from '@shared/sefin/government-response';
import { isRecord } from '@shared/sefin/government-response';
import {
  findElements,
  NFSE_NAMESPACE,
  parseXml,
  XmlParseError,
} from '@shared/xml/safe-xml';

import {
  MAX_AUTHORIZED_BASE64_LENGTH,
  MAX_AUTHORIZED_XML_BYTES,
} from './issuance.constants';
import type {
  AuthorizationEvidence,
  AuthorizationProblem,
} from './issuance.types';
import { AUTHORIZATION_PROBLEM } from './issuance.types';

const ENCODED_NFSE_FIELD = 'nfseXmlGZipB64';
const LOOKUP_ACCESS_KEY_FIELD = 'chaveAcesso';
const AUTHORIZED_INFO_ELEMENT = 'infNFSe';
const SOURCE_DPS_ELEMENT = 'infDPS';
const SINGLE_ELEMENT = 1;

function readStringField(body: unknown, field: string): string | null {
  if (!isRecord(body)) return null;

  const value = body[field];
  return typeof value === 'string' ? value : null;
}

interface AuthorizedIds {
  nfse: string | null;
  dps: string | null;
}

function singleId(document: Document, element: string): string | null {
  const found = findElements(document, NFSE_NAMESPACE, element);
  return found.length === SINGLE_ELEMENT ? found[0].getAttribute('Id') : null;
}

function authorizedIds(xml: string): AuthorizedIds | null {
  try {
    const document = parseXml(xml, MAX_AUTHORIZED_XML_BYTES);
    return {
      nfse: singleId(document, AUTHORIZED_INFO_ELEMENT),
      dps: singleId(document, SOURCE_DPS_ELEMENT),
    };
  } catch (error) {
    if (error instanceof XmlParseError) return null;
    throw error;
  }
}

function unconfirmed(problem: AuthorizationProblem): AuthorizationEvidence {
  return { authorized: null, problem };
}

export function authorizationEvidence(
  response: GovernmentResponse,
  dpsId: string,
): AuthorizationEvidence {
  if (!isSuccessStatus(response.status)) {
    return unconfirmed(AUTHORIZATION_PROBLEM.HTTP_FAILURE);
  }
  if (response.malformed) {
    return unconfirmed(AUTHORIZATION_PROBLEM.UNREADABLE);
  }

  const xml = gunzipBase64(readStringField(response.body, ENCODED_NFSE_FIELD), {
    maxEncodedLength: MAX_AUTHORIZED_BASE64_LENGTH,
    maxDecodedBytes: MAX_AUTHORIZED_XML_BYTES,
  });
  const ids = xml === null ? null : authorizedIds(xml);
  if (
    xml === null ||
    !ids?.nfse ||
    !AUTHORIZED_NFSE_ID_PATTERN.test(ids.nfse)
  ) {
    return unconfirmed(AUTHORIZATION_PROBLEM.UNREADABLE);
  }
  if (ids.dps !== dpsId) {
    return unconfirmed(AUTHORIZATION_PROBLEM.DPS_MISMATCH);
  }

  const accessKey = ids.nfse.slice(AUTHORIZED_NFSE_ID_PREFIX.length);
  return { authorized: { xml, accessKey }, problem: null };
}

export function accessKeyFromLookup(lookup: {
  status: number;
  body: unknown;
}): string | null {
  if (!isSuccessStatus(lookup.status)) return null;

  const accessKey = readStringField(lookup.body, LOOKUP_ACCESS_KEY_FIELD);
  return accessKey !== null && NFSE_ACCESS_KEY_PATTERN.test(accessKey)
    ? accessKey
    : null;
}
