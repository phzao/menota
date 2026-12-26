'use client';

import { useActionState } from 'react';

import { Field } from '@/components/field';
import { FormAlert } from '@/components/form-alert';
import { SubmitButton } from '@/components/submit-button';
import { enableProductionAction } from '@/lib/actions/settings';
import { EMPTY_FORM_STATE } from '@/lib/form-state';

export function ProductionForm() {
  const [state, action] = useActionState(
    enableProductionAction,
    EMPTY_FORM_STATE,
  );
  return (
    <form action={action} className="form">
      <FormAlert state={state} />
      <Field
        name="confirmDocument"
        label="Para confirmar, digite o CPF/CNPJ da empresa"
        hint="A partir daí as notas têm validade fiscal. Voltar para homologação é livre."
      >
        <input
          id="confirmDocument"
          name="confirmDocument"
          autoComplete="off"
          required
        />
      </Field>
      <SubmitButton label="Ligar produção" pendingLabel="Ligando…" />
    </form>
  );
}
