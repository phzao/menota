'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { reconcilePendingAction } from '@/lib/actions/operations';

const FAILED_CHECK =
  'Não foi possível consultar as pendências agora. Recarregue a página para tentar de novo.';

export function PendingRefresher() {
  const router = useRouter();
  const started = useRef(false);
  const [checking, setChecking] = useState(true);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    reconcilePendingAction()
      .then((check) => {
        setWarning(check.warning);
        if (check.consulted > 0) router.refresh();
      })
      .catch(() => setWarning(FAILED_CHECK))
      .finally(() => setChecking(false));
  }, [router]);

  if (checking) {
    return (
      <p className="muted" role="status">
        Consultando a Sefin sobre notas pendentes…
      </p>
    );
  }
  return warning ? (
    <p className="notice notice-warning" role="status">
      {warning}
    </p>
  ) : null;
}
