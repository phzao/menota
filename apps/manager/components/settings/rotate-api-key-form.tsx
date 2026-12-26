'use client';

import { useActionState } from 'react';

import { IssuedApiKey } from '@/components/settings/issued-api-key';
import { SubmitButton } from '@/components/submit-button';
import { rotateApiKeyAction } from '@/lib/actions/settings';
import type { ApiKeyState } from '@/lib/form-state';

const INITIAL: ApiKeyState = { error: null, apiKey: null };

export function RotateApiKeyForm({ keyId }: { keyId: string }) {
  const [state, action] = useActionState(rotateApiKeyAction, INITIAL);
  if (state.apiKey) return <IssuedApiKey apiKey={state.apiKey} />;
  return (
    <details>
      <summary>Trocar segredo</summary>
      <form action={action} className="form">
        <input type="hidden" name="keyId" value={keyId} />
        <small className="hint">
          O segredo atual para de funcionar na hora. Permissões e histórico da
          integração continuam os mesmos.
        </small>
        <SubmitButton label="Trocar agora" pendingLabel="Trocando…" />
        {state.error ? (
          <p className="notice notice-error">{state.error}</p>
        ) : null}
      </form>
    </details>
  );
}
