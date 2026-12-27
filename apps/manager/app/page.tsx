import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ApiFailure } from '@/components/api-failure';
import { Notice } from '@/components/notice';
import { ISS_TAXATION, optionLabel } from '@/lib/fiscal-options';
import {
  daysUntil,
  environmentLabel,
  formatDate,
  formatDateTime,
  formatDocument,
} from '@/lib/format';
import { certificateMessage } from '@/lib/messages';
import { loadPanelState } from '@/lib/server/panel-state';
import {
  clockLabel,
  PRODUCTION_CONDITION_LABELS,
  REVOCATION_LABELS,
} from '@/lib/status-labels';
import { isSetupComplete } from '@/lib/wizard';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const state = await loadPanelState();
  if (!state.ok) return <ApiFailure error={state.error} />;

  const { status, templates, facts } = state;
  const { settings } = status;
  const local = settings.mode === 'local';
  if (local && !isSetupComplete(facts)) redirect('/assistente');

  const certificate = settings.certificate;
  const daysLeft = certificate
    ? daysUntil(certificate.validTo, new Date())
    : null;

  return (
    <div className="stack">
      {local && !status.backup.lastManualBackupAt ? (
        <Notice tone="warning">
          Nenhum backup manual foi feito.{' '}
          <Link href="/configuracoes#backup">Fazer backup agora</Link>.
        </Notice>
      ) : null}
      {status.restore && status.restore.numberingDecision === null ? (
        <Notice tone="warning">
          Instalação restaurada: decida a numeração antes de ligar a produção.{' '}
          <Link href="/configuracoes#numeracao">Decidir</Link>.
        </Notice>
      ) : null}
      <div className="grid">
        <section className="card">
          <h2>Empresa</h2>
          {settings.issuer ? (
            <dl className="facts">
              <dt>CPF/CNPJ</dt>
              <dd>{formatDocument(settings.issuer.document.value)}</dd>
              <dt>Município (IBGE)</dt>
              <dd>{settings.issuer.municipalityCode}</dd>
            </dl>
          ) : (
            <p className="muted">Não configurada.</p>
          )}
          {local ? <Link href="/assistente?etapa=empresa">Alterar</Link> : null}
        </section>

        <section className="card">
          <h2>Certificado</h2>
          {status.certificateProblem ? (
            <Notice tone="error">
              {certificateMessage(status.certificateProblem)}
            </Notice>
          ) : null}
          {certificate ? (
            <dl className="facts">
              <dt>Titular</dt>
              <dd>{certificate.subject}</dd>
              <dt>Validade</dt>
              <dd>
                até {formatDate(certificate.validTo)}
                {daysLeft !== null && daysLeft >= 0
                  ? ` (${daysLeft} dias)`
                  : ''}
              </dd>
              <dt>Revogação</dt>
              <dd>
                {status.revocation
                  ? REVOCATION_LABELS[status.revocation.status]
                  : '—'}
              </dd>
            </dl>
          ) : (
            <p className="muted">Nenhum certificado salvo.</p>
          )}
          {certificate?.warnings.includes('expires_soon') ? (
            <Notice tone="warning">
              O certificado vence em breve. Providencie a renovação.
            </Notice>
          ) : null}
          {local ? (
            <Link href="/assistente?etapa=certificado">Trocar certificado</Link>
          ) : null}
        </section>

        <section className="card">
          <h2>Ambiente</h2>
          <p>
            <strong>{environmentLabel(settings.environment)}</strong>
            {settings.production.enabled
              ? ` desde ${formatDateTime(settings.production.enabledAt)}`
              : ''}
          </p>
          <h3>Para ligar a produção</h3>
          <ul className="checks">
            {Object.entries(status.productionChecklist.conditions).map(
              ([condition, met]) => (
                <li
                  key={condition}
                  className={met ? 'check check-passed' : 'check check-failed'}
                >
                  <span aria-hidden="true">{met ? '✓' : '✗'}</span>{' '}
                  {
                    PRODUCTION_CONDITION_LABELS[
                      condition as keyof typeof PRODUCTION_CONDITION_LABELS
                    ]
                  }
                </li>
              ),
            )}
          </ul>
        </section>

        <section className="card">
          <h2>Relógio</h2>
          <p>{clockLabel(status.clock)}</p>
          {status.clock.status === 'blocked' ? (
            <Notice tone="error">
              Novas notas e cancelamentos estão bloqueados até o relógio ser
              corrigido.
            </Notice>
          ) : null}
        </section>

        {local ? (
          <section className="card card-wide">
            <h2>Serviços que você emite</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Serviço</th>
                  <th scope="col">Código do serviço</th>
                  <th scope="col">Tributação do ISS</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((template) => (
                  <tr key={template.id}>
                    <td>{template.name}</td>
                    <td>{template.nationalTaxCode}</td>
                    <td>{optionLabel(ISS_TAXATION, template.issTaxation)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Link href="/assistente?etapa=modelo">Cadastrar serviço</Link>
          </section>
        ) : null}
      </div>
    </div>
  );
}
