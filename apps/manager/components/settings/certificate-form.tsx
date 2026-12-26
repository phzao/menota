'use client';

import { useActionState } from 'react';

import { Field } from '@/components/field';
import { FormAlert } from '@/components/form-alert';
import { SubmitButton } from '@/components/submit-button';
import { saveCertificateAction } from '@/lib/actions/settings';
import { EMPTY_FORM_STATE } from '@/lib/form-state';
import type { CheckState } from '@/lib/messages';
import type { ReturnPath } from '@/lib/return-path';

const CHECK_MARK: Record<CheckState, string> = {
  passed: '✓',
  failed: '✗',
  not_checked: '—',
};

const CHECK_LABEL: Record<CheckState, string> = {
  passed: 'aprovado',
  failed: 'reprovado',
  not_checked: 'não verificado',
};

export function CertificateForm({ returnTo }: { returnTo: ReturnPath }) {
  const [state, action] = useActionState(
    saveCertificateAction,
    EMPTY_FORM_STATE,
  );

  return (
    <form action={action} className="form">
      <input type="hidden" name="returnTo" value={returnTo} />
      <FormAlert state={state} />
      {state.checks ? (
        <ul className="checks" aria-label="Verificações do certificado">
          {state.checks.map((check) => (
            <li key={check.label} className={`check check-${check.state}`}>
              <span aria-hidden="true">{CHECK_MARK[check.state]}</span>{' '}
              {check.label}
              <span className="sr-only"> ({CHECK_LABEL[check.state]})</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Field
        name="certificate"
        label="Certificado A1 (.pfx ou .p12)"
        hint="O arquivo vai só para a API desta instalação e fica num volume que o painel não lê."
      >
        <input
          id="certificate"
          name="certificate"
          type="file"
          accept=".pfx,.p12"
          required
        />
      </Field>
      <Field name="password" label="Senha do certificado">
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="off"
          required
        />
      </Field>
      <SubmitButton label="Enviar e verificar" pendingLabel="Verificando…" />
    </form>
  );
}
