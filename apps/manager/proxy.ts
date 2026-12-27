import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { guardRequest, parseAllowedHosts } from './lib/request-guard';

const FORBIDDEN = 403;

export function proxy(request: NextRequest): NextResponse {
  const verdict = guardRequest(
    {
      method: request.method,
      host: request.headers.get('host'),
      origin: request.headers.get('origin'),
    },
    parseAllowedHosts(process.env.ME_NOTA_PANEL_HOSTS),
  );
  if (verdict.allowed) return NextResponse.next();

  return new NextResponse('Requisição recusada pelo painel.', {
    status: FORBIDDEN,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
