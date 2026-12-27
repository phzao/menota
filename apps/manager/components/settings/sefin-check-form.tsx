'use client';

import { useActionState } from 'react';

import { Field } from '@/components/field';
import { SubmitButton } from '@/components/submit-button';
import { checkCertificateAction } from '@/lib/actions/settings';
import type { CertificateCheckState } from '@/lib/form-state';
import { certificateMessage, diagnosticMessage } from '@/lib/messages';
import { REVOCATION_LABELS } from '@/lib/status-labels';

const INITIAL: CertificateCheckState = { error: null, result: null };

export function SefinCheckForm({ environment }: { environment: string }) {
  const [state, action] = useActionState(checkCertificateAction, INITIAL);
  const result = state.result;

  return (
    <form action={action} className="form">
      <Field
        name="environment"
        label="Testar o certificado na Sefin de"
        hint="Consulta só leitura: nada é emitido. Em produção, o teste aceito é uma das condições para ligar a produção."
      >
        <select id="environment" name="environment" defaultValue={environment}>
          <option value="restricted">Homologação</option>
          <option value="production">Produção</option>
        </select>
      </Field>
      <SubmitButton
        label="Testar conexão e revogação"
        pendingLabel="Testando…"
      />
      {state.error ? (
        <p className="notice notice-error">{state.error}</p>
      ) : null}
      {result?.certificateProblem ? (
        <p className="notice notice-error">
          {certificateMessage(result.certificateProblem)}
        </p>
      ) : null}
      {result?.sefin ? (
        <p
          className={
            result.sefin.accepted
              ? 'notice notice-success'
              : 'notice notice-error'
          }
        >
          {diagnosticMessage(result.sefin.diagnostic)}
        </p>
      ) : null}
      {result?.revocation ? (
        <p className="muted">
          Revogação: {REVOCATION_LABELS[result.revocation.status]}
        </p>
      ) : null}
    </form>
  );
}
