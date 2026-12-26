'use client';

import { useActionState } from 'react';

import { Field, Select } from '@/components/field';
import { FormAlert } from '@/components/form-alert';
import { SubmitButton } from '@/components/submit-button';
import { saveIssuerAction } from '@/lib/actions/settings';
import type { IssuerProfile } from '@/lib/api-types';
import {
  SIMPLE_NATIONAL_OPTIONS,
  SIMPLE_NATIONAL_TAX_REGIMES,
  SPECIAL_REGIMES,
} from '@/lib/fiscal-options';
import { EMPTY_FORM_STATE } from '@/lib/form-state';
import { formatDocument } from '@/lib/format';
import type { ReturnPath } from '@/lib/return-path';

interface IssuerFormProps {
  issuer: IssuerProfile | null;
  documentLocked: boolean;
  returnTo: ReturnPath;
}

export function IssuerForm({
  issuer,
  documentLocked,
  returnTo,
}: IssuerFormProps) {
  const [state, action] = useActionState(saveIssuerAction, EMPTY_FORM_STATE);
  const value = (name: string, current: string | null | undefined) =>
    state.values[name] ?? current ?? '';

  return (
    <form action={action} className="form">
      <input type="hidden" name="returnTo" value={returnTo} />
      <FormAlert state={state} />
      <Field
        name="document"
        label="CPF ou CNPJ da empresa"
        error={state.fields.document}
        hint={
          documentLocked
            ? 'Bloqueado: já existe operação fiscal nesta instalação.'
            : 'Depois da primeira nota, não poderá ser trocado.'
        }
      >
        <input
          id="document"
          name="document"
          inputMode="numeric"
          autoComplete="off"
          required
          readOnly={documentLocked}
          defaultValue={value(
            'document',
            issuer ? formatDocument(issuer.document.value) : '',
          )}
        />
      </Field>
      <Field
        name="municipalityCode"
        label="Código IBGE do município"
        error={state.fields.municipalityCode}
        hint="7 dígitos. Ex.: 4205407 (Florianópolis)."
      >
        <input
          id="municipalityCode"
          name="municipalityCode"
          inputMode="numeric"
          pattern="\d{7}"
          required
          defaultValue={value('municipalityCode', issuer?.municipalityCode)}
        />
      </Field>
      <Field
        name="municipalRegistration"
        label="Inscrição municipal (opcional)"
        error={state.fields.municipalRegistration}
      >
        <input
          id="municipalRegistration"
          name="municipalRegistration"
          defaultValue={value(
            'municipalRegistration',
            issuer?.municipalRegistration,
          )}
        />
      </Field>
      <Field
        name="simpleNationalOption"
        label="Simples Nacional"
        error={state.fields.simpleNationalOption}
      >
        <Select
          name="simpleNationalOption"
          options={SIMPLE_NATIONAL_OPTIONS}
          defaultValue={value(
            'simpleNationalOption',
            issuer?.simpleNationalOption,
          )}
          placeholder="Escolha"
          required
        />
      </Field>
      <Field
        name="simpleNationalTaxRegime"
        label="Regime de apuração (só ME/EPP do Simples)"
        error={state.fields.simpleNationalTaxRegime}
      >
        <Select
          name="simpleNationalTaxRegime"
          options={SIMPLE_NATIONAL_TAX_REGIMES}
          defaultValue={value(
            'simpleNationalTaxRegime',
            issuer?.simpleNationalTaxRegime,
          )}
          placeholder="Não se aplica"
        />
      </Field>
      <Field
        name="specialRegime"
        label="Regime especial de tributação"
        error={state.fields.specialRegime}
      >
        <Select
          name="specialRegime"
          options={SPECIAL_REGIMES}
          defaultValue={value('specialRegime', issuer?.specialRegime ?? '0')}
          required
        />
      </Field>
      <p className="muted">
        Na dúvida sobre regimes e códigos, confirme com seu contador.
      </p>
      <SubmitButton label="Salvar empresa" pendingLabel="Salvando…" />
    </form>
  );
}
