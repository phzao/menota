import { exportBackup } from '@/lib/server/local-api';
import { failedTo } from '@/lib/server/redirect';

const SETTINGS = '/configuracoes';
const ANCHOR = '#backup';
const MIN_PASSWORD_LENGTH = 12;
const FORWARDED_HEADERS = ['content-type', 'content-disposition'];

async function errorCode(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  return typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'string'
    ? body.error
    : 'unexpected_response';
}

export async function POST(request: Request): Promise<Response> {
  const form = await request.formData();
  const password = form.get('password');
  const confirmation = form.get('passwordConfirmation');
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return failedTo(SETTINGS, 'backup_password_too_short', ANCHOR);
  }
  if (password !== confirmation)
    return failedTo(SETTINGS, 'backup_password_mismatch', ANCHOR);

  const upstream = await exportBackup(password);
  if (!(upstream instanceof Response)) {
    return failedTo(SETTINGS, upstream.error, ANCHOR);
  }
  if (!upstream.ok)
    return failedTo(SETTINGS, await errorCode(upstream), ANCHOR);

  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
