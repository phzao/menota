import { gunzipSync, gzipSync } from 'node:zlib';

import { hasErrorCode } from '../errors/error-code';

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const BUFFER_TOO_LARGE = 'ERR_BUFFER_TOO_LARGE';
const ZLIB_ERROR_PREFIX = 'Z_';

export interface DecodingLimits {
  maxEncodedLength: number;
  maxDecodedBytes: number;
}

export function gzipBase64(text: string): string {
  return gzipSync(Buffer.from(text, 'utf8')).toString('base64');
}

export function gunzipBase64(
  encoded: unknown,
  limits: DecodingLimits,
): string | null {
  if (typeof encoded !== 'string') return null;

  const acceptable =
    encoded.length <= limits.maxEncodedLength && BASE64_PATTERN.test(encoded);
  if (!acceptable) return null;

  try {
    return gunzipSync(Buffer.from(encoded, 'base64'), {
      maxOutputLength: limits.maxDecodedBytes,
    }).toString('utf8');
  } catch (error) {
    if (isDecompressionError(error)) return null;
    throw error;
  }
}

function isDecompressionError(error: unknown): boolean {
  return (
    hasErrorCode(error) &&
    (error.code === BUFFER_TOO_LARGE ||
      error.code.startsWith(ZLIB_ERROR_PREFIX))
  );
}
