import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { Notice } from '@/components/notice';
import { PageNotice } from '@/components/page-notice';
import { ApiKeyForm } from '@/components/settings/api-key-form';
import {
  BackupExportForm,
  RestoreForm,
} from '@/components/settings/backup-forms';
import { CertificateForm } from '@/components/settings/certificate-form';
import { IssuerForm } from '@/components/settings/issuer-form';
import { NumberingForm } from '@/components/settings/numbering-form';
import { ProductionForm } from '@/components/settings/production-form';
import { RotateApiKeyForm } from '@/components/settings/rotate-api-key-form';
import { SefinCheckForm } from '@/components/settings/sefin-check-form';
import {
  deactivateTemplateAction,
  reactivateTemplateAction,
  revokeApiKeyAction,
  rotatePanelCredentialAction,
  switchToRestrictedAction,
} from '@/lib/actions/settings';
import { ISS_TAXATION, optionLabel } from '@/lib/fiscal-options';
import { environmentLabel, formatDate, formatDateTime } from '@/lib/format';
import { ISSUED_AT_MARGIN_SECONDS } from '@/lib/issuance-form';
import {
  certificateMessage,
  errorMessage,
  pendingTransmissionsMessage,
} from '@/lib/messages';
import { apiKeys, serviceTemplates } from '@/lib/server/local-api';
import { loadPanelState } from '@/lib/server/panel-state';
import {
  clockLabel,
  PRODUCTION_CONDITION_LABELS,
  REVOCATION_LABELS,
} from '@/lib/status-labels';

export const dynamic = 'force-dynamic';

const PROFILE_LABELS: Record<string, string> = {
  integration: 'Integração',
  operator: 'Operador',
  admin: 'Administrador',
};

function profileOf(
  permissions: readonly string[],
  isOperator: boolean,
): string {
  if (permissions.includes('configure_company')) return PROFILE_LABELS.admin;
  return isOperator ? PROFILE_LABELS.operator : PROFILE_LABELS.integration;
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const pendingTransmissions = pendingTransmissionsMessage(params.vigentes);
  const state = await loadPanelState();
  if (!state.ok) return <ApiFailure error={state.error} />;

  const { status } = state;
  const { settings } = status;
  if (settings.mode !== 'local') {
    return (
      <section className="card">
        <h1>Configurações</h1>
        <Notice tone="info">
          Modo servidor: a configuração vem do arquivo .env e da linha de
          comando.
        </Notice>
      </section>
    );
  }

  const [templates, keys] = await Promise.all([
    serviceTemplates(true),
    apiKeys(),
  ]);
  const production =
    settings.environment === 'production' && settings.production.enabled;

  return (
    <div className="stack">
      <h1>Configurações</h1>
      <PageNotice params={params} />
      {pendingTransmissions ? (
        <Notice tone="warning">{pendingTransmissions}</Notice>
      ) : null}
      <nav className="toc" aria-label="Seções">
        <a href="#empresa">Empresa</a>
        <a href="#certificado">Certificado</a>
        <a href="#modelos">Serviços</a>
        <a href="#ambiente">Ambiente</a>
        <a href="#numeracao">Numeração</a>
        <a href="#credenciais">Credenciais</a>
        <a href="#backup">Backup</a>
        <a href="#relogio">Relógio</a>
      </nav>

      <section className="card" id="empresa">
        <h2>Empresa</h2>
        <IssuerForm
          issuer={settings.issuer}
          documentLocked={settings.issuerDocumentLocked}
          returnTo="/configuracoes"
        />
      </section>

      <section className="card" id="certificado">
        <h2>Certificado</h2>
        {status.certificateProblem ? (
          <Notice tone="error">
            {certificateMessage(status.certificateProblem)}
          </Notice>
        ) : null}
        {settings.certificate ? (
          <dl className="facts">
            <dt>Titular</dt>
            <dd>{settings.certificate.subject}</dd>
            <dt>Emitido por</dt>
            <dd>{settings.certificate.issuer}</dd>
            <dt>Validade</dt>
            <dd>
              {formatDate(settings.certificate.validFrom)} a{' '}
              {formatDate(settings.certificate.validTo)}
            </dd>
            <dt>Revogação</dt>
            <dd>
              {status.revocation
                ? REVOCATION_LABELS[status.revocation.status]
                : '—'}
            </dd>
            <dt>Último teste na produção</dt>
            <dd>{formatDateTime(status.productionSefinCheckedAt)}</dd>
          </dl>
        ) : null}
        <SefinCheckForm environment={settings.environment} />
        <h3>Trocar certificado</h3>
        <p className="muted">
          Enviar outro certificado volta a instalação para homologação.
        </p>
        <CertificateForm returnTo="/configuracoes" />
      </section>

      <section className="card" id="modelos">
        <h2>Serviços que você emite</h2>
        {templates.ok ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Serviço</th>
                <th scope="col">Código do serviço</th>
                <th scope="col">Tributação do ISS</th>
                <th scope="col">Situação</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {templates.data.map((template) => (
                <tr key={template.id}>
                  <td>{template.name}</td>
                  <td>{template.nationalTaxCode}</td>
                  <td>{optionLabel(ISS_TAXATION, template.issTaxation)}</td>
                  <td>
                    {template.active ? 'Disponível para emissão' : 'Desativado'}
                  </td>
                  <td className="actions">
                    <Link href={`/configuracoes/modelos/${template.id}`}>
                      Editar
                    </Link>
                    <form
                      action={
                        template.active
                          ? deactivateTemplateAction
                          : reactivateTemplateAction
                      }
                    >
                      <input
                        type="hidden"
                        name="templateId"
                        value={template.id}
                      />
                      <button type="submit">
                        {template.active ? 'Desativar' : 'Reativar'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Notice tone="error">{errorMessage(templates.error)}</Notice>
        )}
        <Link className="button" href="/configuracoes/modelos/novo">
          Cadastrar serviço
        </Link>
      </section>

      <section className="card" id="ambiente">
        <h2>Ambiente e produção</h2>
        <p>
          Ambiente atual:{' '}
          <strong>{environmentLabel(settings.environment)}</strong>
          {production
            ? ` desde ${formatDateTime(settings.production.enabledAt)}`
            : ''}
          .
        </p>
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
        {production ? (
          <form action={switchToRestrictedAction}>
            <button type="submit">Voltar para homologação</button>
          </form>
        ) : status.productionChecklist.ready ? (
          <ProductionForm />
        ) : (
          <p className="muted">
            Complete os itens acima para ligar a produção. Para o teste na Sefin
            de produção, use “Testar conexão” na seção Certificado.
          </p>
        )}
      </section>

      <section className="card" id="numeracao">
        <h2>Numeração</h2>
        <p>
          Série das notas: <strong>{settings.dpsSeries}</strong>
        </p>
        <p className="muted">
          Cada envio à Sefin é identificado por série e número, e o número
          cresce sozinho. O número da nota fiscal quem gera é a Sefin, em
          sequência para a sua empresa, qualquer que seja a série.
        </p>
        {status.restore && status.restore.numberingDecision === null ? (
          <Notice tone="warning">
            Esta instalação foi restaurada de um backup de{' '}
            {formatDateTime(status.restore.backupCreatedAt)}. A produção só pode
            ser ligada depois desta decisão, porque a máquina original pode ter
            emitido notas depois do backup. A Sefin não permite provar que um
            número está livre.
          </Notice>
        ) : null}
        {status.restore?.numberingDecision ? (
          <p className="muted">
            Decisão registrada em {formatDateTime(status.restore.decidedAt)}:{' '}
            {status.restore.numberingDecision === 'new_series'
              ? `série nova ${status.restore.decidedSeries}`
              : `continuar a série ${status.restore.decidedSeries}`}
            .
          </p>
        ) : null}
        <NumberingForm
          currentSeries={settings.dpsSeries}
          afterRestore={Boolean(
            status.restore && status.restore.numberingDecision === null,
          )}
        />
      </section>

      <section className="card" id="credenciais">
        <h2>Credenciais</h2>
        <ApiKeyForm />
        {keys.ok && keys.data.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Chave</th>
                <th scope="col">Perfil</th>
                <th scope="col">Criada</th>
                <th scope="col">Situação</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {keys.data.map((key) => (
                <tr key={key.keyId}>
                  <td>
                    <code>{key.keyId.slice(0, 8)}…</code>
                  </td>
                  <td>{profileOf(key.permissions, key.isOperator)}</td>
                  <td>{formatDate(key.createdAt)}</td>
                  <td>
                    {key.revokedAt
                      ? `Revogada em ${formatDate(key.revokedAt)}`
                      : 'Ativa'}
                  </td>
                  <td>
                    {key.revokedAt ? null : (
                      <>
                        <RotateApiKeyForm keyId={key.keyId} />
                        <form action={revokeApiKeyAction}>
                          <input type="hidden" name="keyId" value={key.keyId} />
                          <button type="submit">Revogar</button>
                        </form>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <h3>Credencial do painel</h3>
        <p className="muted">
          Troca o segredo que o painel usa para falar com a API. O anterior
          deixa de valer na hora; nada mais muda.
        </p>
        <form action={rotatePanelCredentialAction}>
          <button type="submit">Trocar credencial do painel</button>
        </form>
      </section>

      <section className="card" id="backup">
        <h2>Backup</h2>
        <p>
          Último backup manual:{' '}
          <strong>
            {status.backup.lastManualBackupAt
              ? formatDateTime(status.backup.lastManualBackupAt)
              : 'nunca'}
          </strong>
        </p>
        {status.backup.lastManualBackupAt ? null : (
          <Notice tone="warning">
            Nenhum backup manual foi feito. Sem ele, perder este computador
            significa perder a instalação.
          </Notice>
        )}
        <BackupExportForm />
        <h3 id="restaurar">Restaurar</h3>
        <RestoreForm returnTo="/configuracoes" />
      </section>

      <section className="card" id="relogio">
        <h2>Relógio</h2>
        <p>{clockLabel(status.clock)}</p>
        <p className="muted">
          Medido em cada resposta da Sefin. Até 30 s é normal; de 30 s a 2 min,
          aviso; acima de 2 min em duas medições seguidas, novas notas e
          cancelamentos ficam bloqueados até o relógio ser acertado.
        </p>
        <p className="muted">
          O horário de emissão das notas segue o relógio da Sefin e fica{' '}
          {ISSUED_AT_MARGIN_SECONDS} segundos antes do atual. A Sefin recusa
          notas com horário no futuro (erro E0008), mesmo que seja por um
          segundo; essa folga evita a recusa e não muda a competência nem os
          prazos da nota.
        </p>
      </section>
    </div>
  );
}
