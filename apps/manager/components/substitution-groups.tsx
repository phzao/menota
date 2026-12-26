import Link from 'next/link';

import type { SubstitutionGroup } from '@/lib/api-types';
import {
  EVENT_STATE_LABELS,
  operationStateLabel,
  SUBSTITUTION_STATUS_TEXT,
} from '@/lib/operation-status';

function CancellationNote({ state }: { state: string | null }) {
  return state ? (
    <span className="muted">
      {' '}
      · cancelamento {EVENT_STATE_LABELS[state] ?? state}
    </span>
  ) : null;
}

export function SubstitutionGroups({
  groups,
  currentId,
}: {
  groups: readonly SubstitutionGroup[];
  currentId: string;
}) {
  if (groups.length === 0) return null;
  return (
    <section className="card">
      <h2>Substituições</h2>
      {groups.map((group) => {
        const text = SUBSTITUTION_STATUS_TEXT[group.status];
        return (
          <div key={group.originalOperationId} className="issue">
            <h3>{text.title}</h3>
            <p>{text.explanation}</p>
            <ul>
              <li>
                {group.originalOperationId === currentId ? (
                  'Nota original (esta)'
                ) : (
                  <Link href={`/notas/${group.originalOperationId}`}>
                    Nota original
                  </Link>
                )}
                <CancellationNote state={group.originalCancellation} />
              </li>
              {group.substitutions.map((substitution, index) => (
                <li key={substitution.id}>
                  {substitution.id === currentId ? (
                    `Substituição ${index + 1} (esta)`
                  ) : (
                    <Link href={`/notas/${substitution.id}`}>
                      Substituição {index + 1}
                    </Link>
                  )}{' '}
                  · {operationStateLabel(substitution.state)}
                  {substitution.unconfirmedRejection &&
                  substitution.state === 'rejected'
                    ? ', falta confirmar'
                    : ''}
                  <CancellationNote state={substitution.cancellation} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
