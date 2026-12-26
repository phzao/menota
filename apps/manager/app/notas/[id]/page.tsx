import { randomUUID } from 'node:crypto';

import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { PageNotice } from '@/components/page-notice';
import { PendingActions } from '@/components/pending-actions';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';
import { SubstitutionGroups } from '@/components/substitution-groups';
import {
  cancelOperationAction,
  syncCancellationAction,
} from '@/lib/actions/operations';
import {
  environmentLabel,
  formatDate,
  formatDateTime,
  formatDocument,
  formatMoney,
} from '@/lib/format';
import { sefinMessage } from '@/lib/messages';
import {
  canCancel,
  CANCELLATION_REASONS,
  DISCARD_REASONS,
  EVENT_STATE_LABELS,
  pendingIssues,
  rejectionIssue,
} from '@/lib/operation-status';
import {
  getEvent,
  getOperation,
  operationAttempts,
  operationSituation,
} from '@/lib/server/operations-api';
import { loadPanelState } from '@/lib/server/panel-state';

export const dynamic = 'force-dynamic';

const OUTCOME_LABELS: Record<string, string> = {
  authorized: 'autorizada',
  rejected: 'rejeitada',
  uncertain: 'sem resposta conclusiva',
};

export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const [operation, attempts, state, situation] = await Promise.all([
    getOperation(id),
    operationAttempts(id),
    loadPanelState(),
    operationSituation(id),
  ]);
  if (!operation.ok) return <ApiFailure error={operation.error} />;

  const view = operation.data;
  const event = view.cancellation
    ? await getEvent(view.cancellation.eventId)
    : null;
  const currentDigest = state.ok
    ? (state.status.settings.certificate?.digest ?? null)
    : null;
  const rejection = situation.ok ? rejectionIssue(situation.data) : null;
  const issues = [
    ...pendingIssues(view, event?.ok ? event.data : null, currentDigest),
    ...(rejection ? [rejection] : []),
  ];
  const status =
    view.cancellation?.state === 'accepted' ? 'cancelled' : view.state;

  return (
    <div className="stack">
      <p>
        <Link href="/notas">← Notas</Link>
      </p>
      <h1>
        NFS-e {view.nfseNumber ? `nº ${view.nfseNumber}` : '(sem número)'}{' '}
        <StatusBadge status={status} />
      </h1>
      <PageNotice params={query} />

      <section className="card">
        <dl className="facts">
          <dt>Ambiente</dt>
          <dd>{environmentLabel(view.environment)}</dd>
          <dt>Emissão</dt>
          <dd>{formatDateTime(view.summary.issuedAt)}</dd>
          <dt>Tomador</dt>
          <dd>
            {view.summary.takerName ?? '—'}
            {view.summary.takerDocument
              ? ` — ${formatDocument(view.summary.takerDocument)}`
              : ''}
          </dd>
          <dt>Valor</dt>
          <dd>{formatMoney(view.summary.serviceAmount)}</dd>
          <dt>Descrição</dt>
          <dd>{view.summary.serviceDescription ?? '—'}</dd>
          <dt>Chave de acesso</dt>
          <dd>
            <code>{view.accessKey ?? '—'}</code>
          </dd>
          <dt>DPS</dt>
          <dd>
            <code>{view.dpsId}</code>
          </dd>
          {view.replacesOperationId ? (
            <>
              <dt>Substitui</dt>
              <dd>
                <Link href={`/notas/${view.replacesOperationId}`}>
                  nota original
                </Link>
              </dd>
            </>
          ) : null}
          {view.governmentCode ? (
            <>
              <dt>Mensagem da Sefin</dt>
              <dd>
                {view.governmentCode}: {sefinMessage(view.governmentCode, null)}
              </dd>
            </>
          ) : null}
          {view.discardReason ? (
            <>
              <dt>Descartada porque</dt>
              <dd>
                {DISCARD_REASONS[view.discardReason] ?? view.discardReason}
              </dd>
            </>
          ) : null}
          {view.cancellation ? (
            <>
              <dt>Cancelamento</dt>
              <dd>
                {EVENT_STATE_LABELS[view.cancellation.state] ??
                  view.cancellation.state}
              </dd>
            </>
          ) : null}
        </dl>
        {view.state === 'authorized' ? (
          <p className="actions">
            <a className="button" href={`/notas/${view.id}/danfse`}>
              Baixar PDF
            </a>
            <a className="button" href={`/notas/${view.id}/xml`}>
              Baixar XML
            </a>
          </p>
        ) : null}
      </section>

      {issues.length > 0 ? (
        <section className="card">
          <h2>Pendências</h2>
          {issues.map((issue) => (
            <div key={issue.title} className="issue">
              <h3>{issue.title}</h3>
              <p>{issue.explanation}</p>
              <PendingActions
                actions={issue.actions}
                operationId={view.id}
                eventId={view.cancellation?.eventId ?? null}
              />
            </div>
          ))}
        </section>
      ) : null}

      {situation.ok ? (
        <SubstitutionGroups
          groups={situation.data.substitutionGroups}
          currentId={view.id}
        />
      ) : (
        <p className="muted">
          Não foi possível consultar as substituições desta nota. Recarregue a
          página antes de cancelar.
        </p>
      )}

      {view.state === 'authorized' ? (
        <section className="card">
          <h2>Cancelamento</h2>
          {canCancel(view) ? (
            <form action={cancelOperationAction} className="form">
              <input type="hidden" name="id" value={view.id} />
              <input
                type="hidden"
                name="idempotencyKey"
                value={`panel-cancel-${randomUUID()}`}
              />
              <label className="field">
                Motivo
                <select name="reasonCode" defaultValue="1">
                  {CANCELLATION_REASONS.map((reason) => (
                    <option key={reason.value} value={reason.value}>
                      {reason.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Justificativa (15 a 255 caracteres)
                <textarea
                  name="reason"
                  rows={2}
                  minLength={15}
                  maxLength={255}
                  required
                />
              </label>
              <SubmitButton
                label="Cancelar esta NFS-e"
                pendingLabel="Enviando…"
                tone="danger"
              />
            </form>
          ) : (
            <p className="muted">
              Já existe um pedido de cancelamento para esta nota.
            </p>
          )}
          <form action={syncCancellationAction} className="inline-form">
            <input type="hidden" name="id" value={view.id} />
            <button type="submit">
              Sincronizar cancelamento feito no portal
            </button>
          </form>
        </section>
      ) : null}

      <section className="card">
        <h2>Tentativas de envio</h2>
        {attempts.ok && attempts.data.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Início</th>
                <th scope="col">Fim</th>
                <th scope="col">HTTP</th>
                <th scope="col">Resultado</th>
                <th scope="col">Código</th>
              </tr>
            </thead>
            <tbody>
              {attempts.data.map((attempt) => (
                <tr key={attempt.attemptNumber}>
                  <td>{attempt.attemptNumber}</td>
                  <td>{formatDateTime(attempt.startedAt)}</td>
                  <td>{formatDateTime(attempt.finishedAt)}</td>
                  <td>{attempt.httpStatus ?? '—'}</td>
                  <td>
                    {attempt.outcome
                      ? (OUTCOME_LABELS[attempt.outcome] ?? attempt.outcome)
                      : 'sem resposta'}
                  </td>
                  <td>{attempt.governmentCode ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">
            Nenhuma tentativa registrada
            {view.summary.issuedAt
              ? ` desde ${formatDate(view.summary.issuedAt)}`
              : ''}
            .
          </p>
        )}
      </section>
    </div>
  );
}
