import { hasErrorCode } from '../errors/error-code';

const MISSING_EXECUTABLE = 'ENOENT';

export function childProcessEnvironment(
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH, ...extra };
}

export function isMissingExecutable(error: unknown): boolean {
  return hasErrorCode(error) && error.code === MISSING_EXECUTABLE;
}
