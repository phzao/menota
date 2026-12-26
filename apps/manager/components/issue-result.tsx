import Link from 'next/link';

import type { OperationView } from '@/lib/api-types';
import { sefinMessage } from '@/lib/messages';
import type { Tone } from '@/lib/operation-status';
import { STATUS_LABELS } from '@/lib/operation-status';

const TONE_NOTICE: Record<Tone, string> = {
  ok: 'notice-success',
  bad: 'notice-error',
  warn: 'notice-warning',
  muted: 'notice-info',
  info: 'notice-info',
};

export function IssueResult({ operation }: { operation: OperationView }) {
  const label = STATUS_LABELS[operation.state];
  return (
    <div className="stack">
      <p className={`notice ${TONE_NOTICE[label.tone]}`}>
        <strong>{label.label}</strong>
        {operation.nfseNumber ? ` — NFS-e nº ${operation.nfseNumber}` : ''}
      </p>
      {operation.state === 'rejected' && operation.governmentCode ? (
        <p>
          Motivo ({operation.governmentCode}):{' '}
          {sefinMessage(operation.governmentCode, null)}
        </p>
      ) : null}
      {operation.state === 'uncertain' ||
      operation.state === 'needs_attention' ? (
        <p>
          Não foi possível confirmar o resultado com a Sefin. A nota{' '}
          <strong>não será reenviada</strong>; o painel consulta a Sefin e o
          resultado aparece em Notas e Pendências.
        </p>
      ) : null}
      <p className="actions">
        <Link className="button" href={`/notas/${operation.id}`}>
          Ver detalhes
        </Link>
        {operation.state === 'authorized' ? (
          <a className="button" href={`/notas/${operation.id}/danfse`}>
            Baixar PDF
          </a>
        ) : null}
        <a className="button primary" href="/emitir">
          Emitir outra
        </a>
      </p>
    </div>
  );
}
