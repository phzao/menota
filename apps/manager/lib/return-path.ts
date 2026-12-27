export const RETURN_PATHS = ['/assistente', '/configuracoes'] as const;

export type ReturnPath = (typeof RETURN_PATHS)[number];

export function returnPath(value: unknown, fallback: ReturnPath): ReturnPath {
  return RETURN_PATHS.find((path) => path === value) ?? fallback;
}

export function withNotice(
  path: string,
  key: 'erro' | 'ok',
  code: string,
): string {
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}${key}=${encodeURIComponent(code)}`;
}
