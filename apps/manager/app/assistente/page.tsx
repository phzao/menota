import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { Notice } from '@/components/notice';
import { PageNotice } from '@/components/page-notice';
import { RestoreForm } from '@/components/settings/backup-forms';
import { CertificateForm } from '@/components/settings/certificate-form';
import { IssuerForm } from '@/components/settings/issuer-form';
import { TemplateForm } from '@/components/settings/template-form';
import { SIMPLE_NATIONAL_ME_EPP } from '@/lib/fiscal-options';
import { formatDate } from '@/lib/format';
import { loadPanelState } from '@/lib/server/panel-state';
import type { WizardStep } from '@/lib/wizard';
import { reachableStep, WIZARD_STEPS } from '@/lib/wizard';

const STEP_TITLES: Record<WizardStep, string> = {
  empresa: 'Empresa',
  certificado: 'Certificado',
  modelo: 'Serviço',
  pronto: 'Pronto',
};

export const dynamic = 'force-dynamic';

export default async function WizardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = await loadPanelState();
  if (!state.ok) return <ApiFailure error={state.error} />;

  const { settings } = state.status;
  if (settings.mode !== 'local') {
    return (
      <section className="card">
        <h1>Assistente</h1>
        <Notice tone="info">
          Esta instalação está em modo servidor: empresa, certificado e ambiente
          vêm do arquivo .env.
        </Notice>
      </section>
    );
  }

  const params = await searchParams;
  const requested = params.etapa;
  const step = reachableStep(
    typeof requested === 'string' ? requested : undefined,
    state.facts,
  );
  const reachedIndex = WIZARD_STEPS.indexOf(
    reachableStep('pronto', state.facts),
  );

  return (
    <section className="card wizard">
      <h1>Assistente de configuração</h1>
      <PageNotice params={params} />
      <ol className="steps">
        {WIZARD_STEPS.map((candidate, index) => (
          <li
            key={candidate}
            className={
              candidate === step
                ? 'step step-current'
                : index <= reachedIndex
                  ? 'step step-done'
                  : 'step'
            }
          >
            {index <= reachedIndex ? (
              <Link href={`/assistente?etapa=${candidate}`}>
                {STEP_TITLES[candidate]}
              </Link>
            ) : (
              <span>{STEP_TITLES[candidate]}</span>
            )}
          </li>
        ))}
      </ol>

      {step === 'empresa' ? (
        <>
          <h2>Dados da empresa</h2>
          <IssuerForm
            issuer={settings.issuer}
            documentLocked={settings.issuerDocumentLocked}
            returnTo="/assistente"
          />
          {settings.issuer ? null : (
            <details className="restore-shortcut">
              <summary>Já tenho um backup do me-nota</summary>
              <RestoreForm returnTo="/assistente" />
            </details>
          )}
        </>
      ) : null}

      {step === 'certificado' ? (
        <>
          <h2>Certificado digital A1</h2>
          {settings.certificate ? (
            <Notice tone="success">
              Certificado atual: {settings.certificate.subject}, válido até{' '}
              {formatDate(settings.certificate.validTo)}. Enviar outro substitui
              este e volta a instalação para homologação.
            </Notice>
          ) : null}
          <CertificateForm returnTo="/assistente" />
        </>
      ) : null}

      {step === 'modelo' && settings.issuer ? (
        <>
          <h2>Cadastre o serviço que você vende</h2>
          <TemplateForm
            usesTaxPercentage={
              settings.issuer.simpleNationalOption === SIMPLE_NATIONAL_ME_EPP
            }
            issuerMunicipality={settings.issuer.municipalityCode}
            returnTo="/assistente"
          />
        </>
      ) : null}

      {step === 'pronto' ? (
        <>
          <h2>Tudo pronto</h2>
          <Notice tone="success">
            Empresa, certificado e{' '}
            {state.templates.length === 1
              ? 'um serviço'
              : `${state.templates.length} serviços`}{' '}
            configurados.
          </Notice>
          <p>
            A instalação começa em <strong>homologação</strong>: as notas não
            têm validade fiscal. Recomendamos emitir algumas notas de teste
            antes de ligar a produção.
          </p>
          <Link className="button primary" href="/">
            Ir para o início
          </Link>
        </>
      ) : null}
    </section>
  );
}
