import { randomUUID } from 'node:crypto';

import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ApiFailure } from '@/components/api-failure';
import { IssueResult } from '@/components/issue-result';
import { Notice } from '@/components/notice';
import { brasiliaDate } from '@/lib/issuance-form';
import {
  issueIdempotencyKey,
  issuePath,
  issueRequestId,
} from '@/lib/issue-request';
import { operationByIdempotencyKey } from '@/lib/server/operations-api';
import { loadPanelState } from '@/lib/server/panel-state';
import { isSetupComplete } from '@/lib/wizard';

import { IssueForm } from './issue-form';

export const dynamic = 'force-dynamic';

export default async function IssuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = await loadPanelState();
  if (!state.ok) return <ApiFailure error={state.error} />;

  const { settings, clock } = state.status;
  if (settings.mode !== 'local') {
    return (
      <section className="card">
        <h1>Emitir</h1>
        <Notice tone="info">
          Em modo servidor, as notas são emitidas pela API com uma chave de
          integração.
        </Notice>
      </section>
    );
  }
  if (!isSetupComplete(state.facts)) redirect('/assistente');

  const requestId = issueRequestId((await searchParams).requestId);
  if (requestId === null) redirect(issuePath(randomUUID()));

  const idempotencyKey = issueIdempotencyKey(requestId);
  const existing = await operationByIdempotencyKey(idempotencyKey);
  if (existing.ok) {
    return (
      <section className="card narrow">
        <h1>Emitir NFS-e</h1>
        <p>Este formulário já foi enviado. Esta é a situação da nota:</p>
        <IssueResult operation={existing.data} />
      </section>
    );
  }
  if (existing.error !== 'not_found') {
    return <ApiFailure error={existing.error} />;
  }

  const production = settings.environment === 'production';
  return (
    <section className="card narrow">
      <h1>Emitir NFS-e</h1>
      {clock.status === 'blocked' ? (
        <Notice tone="error">
          O relógio do computador está muito diferente do horário da Sefin.
          Acerte o relógio antes de emitir.
        </Notice>
      ) : null}
      {production ? (
        <Notice tone="error">
          Ambiente de PRODUÇÃO: a nota terá validade fiscal.
        </Notice>
      ) : (
        <Notice tone="info">
          Homologação: nota de teste, sem validade fiscal. Para ligar a
          produção, veja{' '}
          <Link href="/configuracoes#ambiente">Configurações</Link>.
        </Notice>
      )}
      <IssueForm
        key={requestId}
        templates={state.templates.map((template) => ({
          id: template.id,
          name: template.name,
          description: template.description,
        }))}
        idempotencyKey={idempotencyKey}
        today={brasiliaDate(new Date())}
      />
    </section>
  );
}
