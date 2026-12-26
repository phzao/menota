import { sha256Hex } from '../crypto/sha256';

const ORIGINAL_REQUEST_FORMAT = 'v1';

export interface StoredRequestHash {
  stored: string;
  current: string;
  legacy: string;
  existedBefore: boolean;
}

export function acceptsStoredRequestHash(hash: StoredRequestHash): boolean {
  if (hash.stored === hash.current) return true;

  return hash.existedBefore && hash.stored === hash.legacy;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item ?? null)).join(',')}]`;
  }
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);

  const fields = Object.entries(value)
    .filter(([, field]) => field !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([name, field]) => `${JSON.stringify(name)}:${canonicalJson(field)}`);
  return `{${fields.join(',')}}`;
}

export function originalRequestHash(request: object): string {
  return `${ORIGINAL_REQUEST_FORMAT}:${sha256Hex(canonicalJson(request))}`;
}
