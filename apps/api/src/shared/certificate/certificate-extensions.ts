import type { X509Certificate } from 'node:crypto';

import type { DerElement } from './der-reader';
import {
  DER_TAG,
  derChildren,
  derElement,
  DerError,
  derOid,
} from './der-reader';

const MIN_EXTENSION_PARTS = 2;

export function requiredElement<T>(value: T | undefined): T {
  if (value === undefined) throw new DerError();
  return value;
}

export function extensionValue(
  certificate: X509Certificate,
  oid: string,
): DerElement | null {
  const raw = certificate.raw;
  const root = derElement(raw, 0, raw.length);
  const tbs = derChildren(raw, requiredElement(derChildren(raw, root)[0]));
  const extensions = tbs.find((item) => item.tag === DER_TAG.CONTEXT_3);
  if (!extensions) return null;

  const sequence = requiredElement(derChildren(raw, extensions)[0]);
  for (const extension of derChildren(raw, sequence)) {
    const parts = derChildren(raw, extension);
    if (parts.length < MIN_EXTENSION_PARTS) continue;
    if (derOid(raw, requiredElement(parts[0])) !== oid) continue;

    const octet = requiredElement(parts[parts.length - 1]);
    if (octet.tag !== DER_TAG.OCTET_STRING) throw new DerError();
    return derElement(raw, octet.start, octet.end);
  }
  return null;
}
