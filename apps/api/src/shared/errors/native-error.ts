import { types } from 'node:util';

export function isNativeError(error: unknown): error is Error {
  return types.isNativeError(error) || error instanceof Error;
}
