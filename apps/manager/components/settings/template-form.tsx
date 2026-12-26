'use client';

import { useActionState } from 'react';

import { Field, Select } from '@/components/field';
import { FormAlert } from '@/components/form-alert';
import { SubmitButton } from '@/components/submit-button';
import { saveTemplateAction } from '@/lib/actions/settings';
import type { ServiceTemplate } from '@/lib/api-types';
import { ISS_TAXATION, ISS_WITHHOLDING } from '@/lib/fiscal-options';
import { EMPTY_FORM_STATE } from '@/lib/form-state';
import type { ReturnPath } from '@/lib/return-path';

interface TemplateFormProps {
  usesTaxPercentage: boolean;
  issuerMunicipality: string;
  returnTo: ReturnPath;
  template?: ServiceTemplate;
}

export function TemplateForm({
  usesTaxPercentage,
  issuerMunicipality,
  returnTo,
  template,
}: TemplateFormProps) {
  const [state, action] = useActionState(saveTemplateAction, EMPTY_FORM_STATE);
  const stored: Record<string, string> = template
    ? {
        name: template.name,
        nationalTaxCode: template.nationalTaxCode,
        nbs: template.nbs ?? '',
        description: template.description,
        providedAtMunicipalityCode: template.providedAtMunicipalityCode,
        issTaxation: template.issTaxation,
        issWithheld: template.issWithheld,
        totalTaxPercentage:
          template.totalTaxPercentage?.replace('.', ',') ?? '',
      }
    : {};
  const value = (name: string, fallback = '') =>
    state.values[name] ?? stored[name] ?? fallback;
  const advancedOpen = Boolean(
    state.fields.nbs ||
    state.fields.providedAtMunicipalityCode ||
    value('nbs') ||
    value('providedAtMunicipalityCode'),
  );

  return (
    <form action={action} className="form">
      <input type="hidden" name="returnTo" value={returnTo} />
      <input type="hidden" name="templateId" value={template?.id ?? ''} />
      <FormAlert state={state} />
      <Field
        name="name"
        label="Nome do serviço"
        error={state.fields.name}
        hint="Como você chama este serviço. Aparece só no painel, para escolher na hora de emitir. Ex.: Desenvolvimento de software."
      >
        <input
          id="name"
          name="name"
          required
          maxLength={80}
          defaultValue={value('name')}
        />
      </Field>
      <Field
        name="nationalTaxCode"
        label="Código do serviço (6 dígitos)"
        error={state.fields.nationalTaxCode}
        hint="Item, subitem e desdobramento da lista nacional de serviços (LC 116). Ex.: 010101 = análise e desenvolvimento de sistemas. Confirme com seu contador."
      >
        <input
          id="nationalTaxCode"
          name="nationalTaxCode"
          inputMode="numeric"
          pattern="\d{6}"
          required
          defaultValue={value('nationalTaxCode')}
        />
      </Field>
      <Field
        name="description"
        label="Descrição que vai na nota"
        error={state.fields.description}
        hint="Texto que descreve o serviço para o cliente. Você pode ajustar em cada emissão."
      >
        <textarea
          id="description"
          name="description"
          required
          maxLength={2000}
          rows={3}
          defaultValue={value('description')}
        />
      </Field>
      <Field
        name="issTaxation"
        label="Tributação do ISS"
        error={state.fields.issTaxation}
        hint="Quase sempre “Operação tributável”. As outras opções são para exportação, imunidade ou não incidência."
      >
        <Select
          name="issTaxation"
          options={ISS_TAXATION}
          defaultValue={value('issTaxation', '1')}
          required
        />
      </Field>
      <Field
        name="issWithheld"
        label="Retenção do ISS"
        error={state.fields.issWithheld}
        hint="“Não retido” quando você mesmo paga o ISS. “Retido pelo tomador” quando o cliente desconta e recolhe por você."
      >
        <Select
          name="issWithheld"
          options={ISS_WITHHOLDING}
          defaultValue={value('issWithheld', '1')}
          required
        />
      </Field>
      {usesTaxPercentage ? (
        <>
          <input type="hidden" name="taxTotalKind" value="percentage" />
          <Field
            name="totalTaxPercentage"
            label="Percentual aproximado de tributos (%)"
            error={state.fields.taxTotal ?? state.fields.totalTaxPercentage}
            hint="Total aproximado de impostos que a lei manda informar na nota. No Simples, use a alíquota efetiva do DAS informada pelo contador. Ex.: 6,00."
          >
            <input
              id="totalTaxPercentage"
              name="totalTaxPercentage"
              inputMode="decimal"
              required
              defaultValue={value('totalTaxPercentage')}
            />
          </Field>
        </>
      ) : (
        <>
          <input type="hidden" name="taxTotalKind" value="indicator" />
          <p className="muted">
            Total de tributos: será enviado o indicador “não informar valor”
            (empresa fora do regime ME/EPP do Simples).
          </p>
          {state.fields.taxTotal ? (
            <p className="field-error">{state.fields.taxTotal}</p>
          ) : null}
        </>
      )}
      <details className="advanced" open={advancedOpen}>
        <summary>Avançado (normalmente fica em branco)</summary>
        <Field
          name="nbs"
          label="NBS (opcional)"
          error={state.fields.nbs}
          hint="Outra classificação do serviço, com 9 dígitos (Nomenclatura Brasileira de Serviços). Preencha só se o contador indicar."
        >
          <input
            id="nbs"
            name="nbs"
            inputMode="numeric"
            pattern="\d{9}"
            defaultValue={value('nbs')}
          />
        </Field>
        <Field
          name="providedAtMunicipalityCode"
          label="Cidade onde o serviço é feito, se for outra (código IBGE)"
          error={state.fields.providedAtMunicipalityCode}
          hint={`Em branco, vale a cidade da empresa (${issuerMunicipality}). Preencha só para serviço prestado em outra cidade.`}
        >
          <input
            id="providedAtMunicipalityCode"
            name="providedAtMunicipalityCode"
            inputMode="numeric"
            pattern="\d{7}"
            defaultValue={value('providedAtMunicipalityCode')}
          />
        </Field>
      </details>
      {template ? (
        <label className="inline">
          <input
            type="checkbox"
            name="active"
            defaultChecked={template.active}
          />{' '}
          Disponível para emissão
        </label>
      ) : null}
      <p className="muted">
        Confirme os códigos com seu contador antes de emitir em produção.
      </p>
      <SubmitButton label="Salvar serviço" pendingLabel="Salvando…" />
    </form>
  );
}
