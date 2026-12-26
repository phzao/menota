'use client';

import { useActionState } from 'react';

import { Field } from '@/components/field';
import { IssuedApiKey } from '@/components/settings/issued-api-key';
import { SubmitButton } from '@/components/submit-button';
import { createApiKeyAction } from '@/lib/actions/settings';
import type { ApiKeyState } from '@/lib/form-state';

const INITIAL: ApiKeyState = { error: null, apiKey: null };

export function ApiKeyForm() {
  const [state, action] = useActionState(createApiKeyAction, INITIAL);
  return (
    <form action={action} className="form">
      <Field
        name="profile"
        label="Nova chave de integração"
        hint="Integração: emitir e cancelar. Operador: também resolver pendências. Administrador: todas as permissões."
      >
        <select id="profile" name="profile" defaultValue="integration">
          <option value="integration">Integração</option>
          <option value="operator">Operador</option>
          <option value="admin">Administrador</option>
        </select>
      </Field>
      <SubmitButton label="Criar chave" pendingLabel="Criando…" />
      {state.error ? (
        <p className="notice notice-error">{state.error}</p>
      ) : null}
      {state.apiKey ? <IssuedApiKey apiKey={state.apiKey} /> : null}
    </form>
  );
}
