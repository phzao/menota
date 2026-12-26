import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_API_KEY_LENGTH = 256;
export const API_KEY_SECRET_BYTES = 32;

const API_KEY_PREFIX = 'nfse';
const API_KEY_PATTERN = /^nfse_([a-f0-9-]{36})_([a-f0-9]{64})$/;

export interface ParsedApiKey {
  keyId: string;
  secret: string;
}

export function parseApiKey(raw: string): ParsedApiKey | null {
  if (raw.length > MAX_API_KEY_LENGTH) return null;

  const parts = API_KEY_PATTERN.exec(raw);
  if (!parts) return null;

  return { keyId: parts[1], secret: parts[2] };
}

export function formatApiKey(key: ParsedApiKey): string {
  return `${API_KEY_PREFIX}_${key.keyId}_${key.secret}`;
}

export function computeSecretMac(secret: string, serverSecret: string): string {
  return createHmac('sha256', serverSecret).update(secret).digest('hex');
}

export function secretMacMatches(
  candidateHex: string,
  storedHex: string,
): boolean {
  const candidate = Buffer.from(candidateHex, 'hex');
  const stored = Buffer.from(storedHex, 'hex');

  return (
    candidate.length === stored.length && timingSafeEqual(candidate, stored)
  );
}
