import { errorMessage } from '@/lib/messages';

const NO_STATUS_ERRORS = new Set([
  'api_unreachable',
  'api_timeout',
  'panel_misconfigured',
  'panel_credential_unreadable',
  'panel_credential_unavailable',
]);

export function ApiFailure({ error }: { error: string }) {
  const unreachable = NO_STATUS_ERRORS.has(error);
  return (
    <section className="card">
      <h1>
        {unreachable
          ? 'Não foi possível falar com a API'
          : 'Não foi possível concluir'}
      </h1>
      <p className="notice notice-error">{errorMessage(error)}</p>
      <p className="muted">Depois de corrigir, recarregue a página.</p>
    </section>
  );
}
