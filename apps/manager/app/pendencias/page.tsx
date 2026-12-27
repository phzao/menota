import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { PageNotice } from '@/components/page-notice';
import { PendingActions } from '@/components/pending-actions';
import { PendingRefresher } from '@/components/pending-refresher';
import { StatusBadge } from '@/components/status-badge';
import type { EventView } from '@/lib/api-types';
import { formatDate, formatDocument, formatMoney } from '@/lib/format';
import { listFilter, listHref } from '@/lib/list-filter';
import { pendingIssues } from '@/lib/operation-status';
import { getEvent, listOperations } from '@/lib/server/operations-api';
import { loadPanelState } from '@/lib/server/panel-state';

export const dynamic = 'force-dynamic';

const PATH = '/pendencias';
const PENDING = 'pending';

export default async function PendingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filter = { ...listFilter(params), state: PENDING };
  const [result, state] = await Promise.all([
    listOperations({ state: PENDING, page: filter.page }),
    loadPanelState(),
  ]);
  if (!result.ok) return <ApiFailure error={result.error} />;

  const currentDigest = state.ok
    ? (state.status.settings.certificate?.digest ?? null)
    : null;
  const events = new Map<string, EventView>();
  await Promise.all(
    result.data.items
      .filter((item) => item.cancellation)
      .map(async (item) => {
        const event = await getEvent(item.cancellation?.eventId ?? '');
        if (event.ok) events.set(item.id, event.data);
      }),
  );

  const { items, total, page, pageSize } = result.data;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="stack">
      <h1>Pendências</h1>
      <PageNotice params={params} />
      <PendingRefresher />
      <p className="muted">
        Notas e cancelamentos sem resultado definitivo. Nada aqui é reenviado
        automaticamente; as consultas à Sefin só leem.
      </p>
      {items.length === 0 ? (
        <section className="card">
          <p className="empty">Nenhuma pendência. 🎉</p>
        </section>
      ) : null}
      {items.map((item) => (
        <section key={item.id} className="card">
          <header className="row">
            <StatusBadge status={item.status} />
            <Link href={`/notas/${item.id}`}>
              {item.summary.takerName ?? 'Tomador não informado'}
              {item.summary.takerDocument
                ? ` — ${formatDocument(item.summary.takerDocument)}`
                : ''}
            </Link>
            <span className="muted">
              {formatDate(item.summary.issuedAt)} ·{' '}
              {formatMoney(item.summary.serviceAmount)}
            </span>
          </header>
          {pendingIssues(item, events.get(item.id) ?? null, currentDigest).map(
            (issue) => (
              <div key={issue.title} className="issue">
                <h3>{issue.title}</h3>
                <p>{issue.explanation}</p>
                <PendingActions
                  actions={issue.actions}
                  operationId={item.id}
                  eventId={item.cancellation?.eventId ?? null}
                  returnTo={PATH}
                />
              </div>
            ),
          )}
        </section>
      ))}
      {lastPage > 1 ? (
        <nav className="pager" aria-label="Páginas">
          {page > 1 ? (
            <Link href={listHref(PATH, filter, page - 1)}>← Anterior</Link>
          ) : (
            <span />
          )}
          <span className="muted">
            Página {page} de {lastPage}
          </span>
          {page < lastPage ? (
            <Link href={listHref(PATH, filter, page + 1)}>Próxima →</Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
