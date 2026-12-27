'use client';

import Link from 'next/link';
import { useActionState } from 'react';

import { Field } from '@/components/field';
import { IssueResult } from '@/components/issue-result';
import { SubmitButton } from '@/components/submit-button';
import { issueAction } from '@/lib/actions/operations';
import { documentLabel } from '@/lib/document';
import { formatDateTime, formatDocument, formatMoney } from '@/lib/format';
import { parseAmount, unmaskedDocument } from '@/lib/issuance-form';
import type { SimilarCheck } from '@/lib/issue-state';
import { INITIAL_ISSUE_STATE } from '@/lib/issue-state';
import { STATUS_LABELS } from '@/lib/operation-status';

export interface TemplateChoice {
  id: string;
  name: string;
  description: string;
}

interface IssueFormProps {
  templates: TemplateChoice[];
  idempotencyKey: string;
  today: string;
}

function SimilarNotice({ check }: { check: SimilarCheck | null }) {
  if (check === null) return null;
  if (!check.available) {
    return (
      <p className="notice notice-info">
        Não foi possível verificar se já existe uma nota parecida. Confira em
        Notas antes de continuar.
      </p>
    );
  }
  if (check.items.length === 0) return null;

  return (
    <div className="notice notice-warning">
      <p>
        Encontramos uma emissão recente para este tomador com o mesmo valor.
        Confira os detalhes antes de continuar para evitar uma emissão
        duplicada.
      </p>
      <ul>
        {check.items.map((item) => (
          <li key={item.id}>
            {STATUS_LABELS[item.state].label}
            {item.nfseNumber ? ` — NFS-e nº ${item.nfseNumber}` : ''}
            {item.summary.issuedAt
              ? ` — ${formatDateTime(item.summary.issuedAt)}`
              : ''}{' '}
            —{' '}
            <a href={`/notas/${item.id}`} target="_blank" rel="noreferrer">
              Ver emissão existente
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function IssueForm({
  templates,
  idempotencyKey,
  today,
}: IssueFormProps) {
  const [state, action] = useActionState(issueAction, INITIAL_ISSUE_STATE);
  const values = state.values;
  const value = (name: keyof NonNullable<typeof values>, fallback = '') =>
    values?.[name] ?? fallback;
  const template = templates.find(
    (candidate) => candidate.id === values?.templateId,
  );

  if (state.phase === 'result' && state.operation) {
    return <IssueResult operation={state.operation} />;
  }

  const document = unmaskedDocument(state.values?.takerDocument ?? '');
  const reviewing =
    state.phase === 'review' && values !== null && state.review !== null;
  const hasSimilar =
    state.similar?.available === true && state.similar.items.length > 0;
  const reviewProduction = state.review?.environment === 'production';

  return (
    <form action={action} className="form">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {state.error ? (
        <p className="notice notice-error" role="alert">
          {state.error}
          {state.conflictOperationId ? (
            <>
              {' '}
              <Link href={`/notas/${state.conflictOperationId}`}>
                Ver a nota existente
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {reviewing ? (
        <div
          className={reviewProduction ? 'review review-production' : 'review'}
        >
          <h2>Confira antes de enviar</h2>
          {reviewProduction ? (
            <p className="strong">PRODUÇÃO: esta nota terá validade fiscal.</p>
          ) : (
            <p className="muted">
              Homologação: nota de teste, sem validade fiscal.
            </p>
          )}
          <SimilarNotice check={state.similar} />
          <dl className="facts">
            <dt>Serviço</dt>
            <dd>{state.review?.template?.name ?? template?.name ?? '—'}</dd>
            <dt>Descrição</dt>
            <dd>
              {values.description ||
                state.review?.template?.description ||
                template?.description}
            </dd>
            <dt>Valor</dt>
            <dd>{formatMoney(parseAmount(values.amount))}</dd>
            <dt>Série da DPS</dt>
            <dd>{state.review?.series}</dd>
            <dt>Competência</dt>
            <dd>{values.competenceDate.split('-').reverse().join('/')}</dd>
            <dt>Tomador</dt>
            <dd>
              {values.takerName} — {documentLabel(document)}{' '}
              {formatDocument(document)}
            </dd>
          </dl>
          {Object.entries(values).map(([name, entry]) => (
            <input key={name} type="hidden" name={name} value={entry} />
          ))}
          <input
            type="hidden"
            name="reviewEnvironment"
            value={state.review?.environment ?? ''}
          />
          <input
            type="hidden"
            name="reviewSeries"
            value={state.review?.series ?? ''}
          />
          <input
            type="hidden"
            name="reviewIssuedAt"
            value={state.review?.issuedAt ?? ''}
          />
          <input
            type="hidden"
            name="reviewTemplateUpdatedAt"
            value={state.review?.template?.updatedAt ?? ''}
          />
          <input
            type="hidden"
            name="reviewTemplateName"
            value={state.review?.template?.name ?? ''}
          />
          <input
            type="hidden"
            name="reviewTemplateDescription"
            value={state.review?.template?.description ?? ''}
          />
          <p className="actions">
            <button type="submit" name="intent" value="edit">
              Voltar e corrigir
            </button>
            <SubmitButton
              label={
                hasSimilar
                  ? 'Continuar com nova emissão'
                  : 'Enviar para a Sefin'
              }
              pendingLabel="Enviando…"
              name="intent"
              value="confirm"
            />
          </p>
        </div>
      ) : (
        <>
          <Field
            name="templateId"
            label="Serviço"
            error={state.errors.templateId}
          >
            <select
              id="templateId"
              name="templateId"
              defaultValue={value('templateId', templates[0]?.id ?? '')}
              required
            >
              {templates.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            name="description"
            label="Descrição (opcional)"
            error={state.errors.description}
            hint="Em branco, vale a descrição cadastrada no serviço."
          >
            <textarea
              id="description"
              name="description"
              rows={3}
              maxLength={2000}
              defaultValue={value('description')}
            />
          </Field>
          <Field
            name="amount"
            label="Valor do serviço (R$)"
            error={state.errors.amount}
          >
            <input
              id="amount"
              name="amount"
              inputMode="decimal"
              required
              defaultValue={value('amount')}
            />
          </Field>
          <Field
            name="competenceDate"
            label="Competência"
            error={state.errors.competenceDate}
          >
            <input
              id="competenceDate"
              name="competenceDate"
              type="date"
              max={today}
              required
              defaultValue={value('competenceDate', today)}
            />
          </Field>
          <Field
            name="takerDocument"
            label="CPF ou CNPJ do tomador"
            error={state.errors.takerDocument}
          >
            <input
              id="takerDocument"
              name="takerDocument"
              autoCapitalize="characters"
              autoComplete="off"
              required
              defaultValue={value('takerDocument')}
            />
          </Field>
          <Field
            name="takerName"
            label="Nome do tomador"
            error={state.errors.takerName}
          >
            <input
              id="takerName"
              name="takerName"
              maxLength={150}
              required
              defaultValue={value('takerName')}
            />
          </Field>
          <SubmitButton
            label="Revisar"
            pendingLabel="Conferindo…"
            name="intent"
            value="review"
          />
        </>
      )}
    </form>
  );
}
