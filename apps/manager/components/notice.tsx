import type { ReactNode } from 'react';

type Tone = 'info' | 'warning' | 'error' | 'success';

export function Notice({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return <div className={`notice notice-${tone}`}>{children}</div>;
}
