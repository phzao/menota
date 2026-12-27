export const DEFAULT_PANEL_HOSTS = [
  'localhost:3000',
  '127.0.0.1:3000',
  '[::1]:3000',
];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export type GuardVerdict =
  | { allowed: true }
  | { allowed: false; reason: 'unknown_host' | 'cross_origin' };

export interface GuardedRequest {
  method: string;
  host: string | null;
  origin: string | null;
}

export function parseAllowedHosts(raw: string | undefined): string[] {
  const hosts = (raw ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0);
  return hosts.length > 0 ? hosts : DEFAULT_PANEL_HOSTS;
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

export function guardRequest(
  request: GuardedRequest,
  allowedHosts: readonly string[],
): GuardVerdict {
  const host = request.host?.toLowerCase() ?? null;
  if (!host || !allowedHosts.includes(host)) {
    return { allowed: false, reason: 'unknown_host' };
  }
  if (SAFE_METHODS.has(request.method.toUpperCase())) return { allowed: true };

  const fromHost = request.origin ? originHost(request.origin) : null;
  return fromHost === host
    ? { allowed: true }
    : { allowed: false, reason: 'cross_origin' };
}
