import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { Notice } from '@/components/notice';
import { PageNotice } from '@/components/page-notice';
import { PendingRefresher } from '@/components/pending-refresher';
import { StatusBadge } from '@/components/status-badge';
import { formatDate, formatDocument, formatMoney } from '@/lib/format';
import { listFilter, listHref } from '@/lib/list-filter';
import { DISCARD_REASONS, STATUS_FILTERS } from '@/lib/operation-status';
import { listOperations } from '@/lib/server/operations-api';

export const dynamic = 'force-dynamic';

const PATH = '/notas';

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filter = listFilter(params);
  const result = await listOperations({
    from: filter.from,
    to: filter.to,
    taker: filter.taker,
    state: filter.state,
    page: filter.page,
  });
  if (!result.ok) return <ApiFailure error={result.error} />;

  const { items, total, page, pageSize } = result.data;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="stack">
      <h1>Notas</h1>
      <PageNotice params={params} />
      <PendingRefresher />
      <form className="filters" method="get" action={PATH}>
        <label>
          De
          <input type="date" name="de" defaultValue={filter.from} />
        </label>
        <label>
          Até
          <input type="date" name="ate" defaultValue={filter.to} />
        </label>
        <label>
          Tomador (CPF/CNPJ)
          <input
            name="tomador"
            defaultValue={filter.taker}
            inputMode="numeric"
          />
        </label>
        <label>
          Situação
          <select name="situacao" defaultValue={filter.state}>
            {STATUS_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Filtrar</button>
      </form>

      <section className="card card-flush">
        {items.length === 0 ? (
          <p className="empty">Nenhuma nota encontrada.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Nº NFS-e</th>
                <th scope="col">Tomador</th>
                <th scope="col">Valor</th>
                <th scope="col">Situação</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{formatDate(item.summary.issuedAt)}</td>
                  <td>{item.nfseNumber ?? '—'}</td>
                  <td>
                    {item.summary.takerName ?? '—'}
                    {item.summary.takerDocument ? (
                      <small className="muted block">
                        {formatDocument(item.summary.takerDocument)}
                      </small>
                    ) : null}
                  </td>
                  <td>{formatMoney(item.summary.serviceAmount)}</td>
                  <td>
                    <StatusBadge status={item.status} />
                    {item.status === 'discarded' && item.discardReason ? (
                      <small className="muted block">
                        {DISCARD_REASONS[item.discardReason] ??
                          item.discardReason}
                      </small>
                    ) : null}
                  </td>
                  <td className="actions">
                    <Link href={`/notas/${item.id}`}>Ver</Link>
                    {item.state === 'authorized' ? (
                      <>
                        <a href={`/notas/${item.id}/danfse`}>PDF</a>
                        <a href={`/notas/${item.id}/xml`}>XML</a>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <nav className="pager" aria-label="Páginas">
        {page > 1 ? (
          <Link href={listHref(PATH, filter, page - 1)}>← Anterior</Link>
        ) : (
          <span />
        )}
        <span className="muted">
          Página {page} de {lastPage} · {total} {total === 1 ? 'nota' : 'notas'}
        </span>
        {page < lastPage ? (
          <Link href={listHref(PATH, filter, page + 1)}>Próxima →</Link>
        ) : (
          <span />
        )}
      </nav>

      <Notice tone="info">
        Guarde os XML das notas autorizadas pelo prazo legal (confirme o prazo
        com seu contador) e faça backup desta instalação regularmente.
      </Notice>
    </div>
  );
}
