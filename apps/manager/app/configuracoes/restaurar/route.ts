import { returnPath } from '@/lib/return-path';
import { restoreBackup } from '@/lib/server/local-api';
import { failedTo, seeOther } from '@/lib/server/redirect';

const SETTINGS = '/configuracoes';
const ANCHOR = '#restaurar';
const WIZARD = '/assistente';
const CONFIRMED = 'on';

export async function POST(request: Request): Promise<Response> {
  const form = await request.formData();
  const back = returnPath(form.get('returnTo'), SETTINGS);
  const anchor = back === WIZARD ? '' : ANCHOR;
  const file = form.get('backup');
  const password = form.get('password');
  if (form.get('confirm') !== CONFIRMED)
    return failedTo(back, 'confirmation_required', anchor);
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    typeof password !== 'string' ||
    !password
  ) {
    return failedTo(back, 'backup_incomplete', anchor);
  }

  const result = await restoreBackup(
    new Uint8Array(await file.arrayBuffer()),
    password,
  );
  if (!result.ok) return failedTo(back, result.error, anchor);

  const params = new URLSearchParams({
    backup: result.data.backupCreatedAt,
    operacoes: String(result.data.normalizedOperations),
    eventos: String(result.data.normalizedEvents),
    ...(result.data.certificateMissing ? { certificado: 'ausente' } : {}),
  });
  return seeOther(`/configuracoes/restaurado?${params.toString()}`);
}
