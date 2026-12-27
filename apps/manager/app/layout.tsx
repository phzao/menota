import './globals.css';

import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { environmentLabel } from '@/lib/format';
import { NAVIGATION } from '@/lib/navigation';
import { loadPanelState } from '@/lib/server/panel-state';

export const metadata: Metadata = {
  title: 'me-nota — NFS-e Nacional',
  description: 'Painel local para emitir NFS-e Nacional',
  robots: { index: false, follow: false },
};

async function EnvironmentStrip() {
  const state = await loadPanelState();
  if (!state.ok) return null;

  const { environment, production } = state.status.settings;
  if (environment === 'production' && production.enabled) {
    return (
      <div className="strip strip-production" role="status">
        PRODUÇÃO — as notas emitidas têm validade fiscal.
      </div>
    );
  }
  return (
    <div className="strip strip-restricted" role="status">
      {environmentLabel(environment)} — notas sem validade fiscal.
    </div>
  );
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            me-nota
          </Link>
          <nav aria-label="Principal">
            {NAVIGATION.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
        </header>
        <EnvironmentStrip />
        <main>{children}</main>
      </body>
    </html>
  );
}
