import Link from 'next/link';

import { ApiFailure } from '@/components/api-failure';
import { TemplateForm } from '@/components/settings/template-form';
import { SIMPLE_NATIONAL_ME_EPP } from '@/lib/fiscal-options';
import { serviceTemplate } from '@/lib/server/local-api';
import { loadPanelState } from '@/lib/server/panel-state';

export const dynamic = 'force-dynamic';

const NEW_TEMPLATE = 'novo';

export default async function TemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const state = await loadPanelState();
  if (!state.ok) return <ApiFailure error={state.error} />;
  const issuer = state.status.settings.issuer;
  if (!issuer) return <ApiFailure error="issuer_not_configured" />;

  const template = id === NEW_TEMPLATE ? null : await serviceTemplate(id);
  if (template && !template.ok) return <ApiFailure error={template.error} />;

  return (
    <section className="card narrow">
      <p>
        <Link href="/configuracoes#modelos">← Configurações</Link>
      </p>
      <h1>
        {template ? `Serviço: ${template.data.name}` : 'Cadastrar serviço'}
      </h1>
      <TemplateForm
        usesTaxPercentage={
          issuer.simpleNationalOption === SIMPLE_NATIONAL_ME_EPP
        }
        issuerMunicipality={issuer.municipalityCode}
        returnTo="/configuracoes"
        template={template?.data}
      />
    </section>
  );
}
