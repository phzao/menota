import { Notice } from '@/components/notice';
import { errorMessage, successMessage } from '@/lib/messages';

type SearchParams = Record<string, string | string[] | undefined>;

export function PageNotice({ params }: { params: SearchParams }) {
  const error = typeof params.erro === 'string' ? params.erro : null;
  const ok = typeof params.ok === 'string' ? successMessage(params.ok) : null;
  if (error) return <Notice tone="error">{errorMessage(error)}</Notice>;
  if (ok) return <Notice tone="success">{ok}</Notice>;
  return null;
}
