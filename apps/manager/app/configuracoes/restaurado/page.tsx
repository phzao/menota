import Link from 'next/link';

import { Notice } from '@/components/notice';
import { formatDateTime } from '@/lib/format';

const COUNT = /^\d{1,9}$/;

function count(value: string | string[] | undefined): number {
  return typeof value === 'string' && COUNT.test(value) ? Number(value) : 0;
}

export default async function RestoredPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const backup =
    typeof params.backup === 'string' &&
    !Number.isNaN(Date.parse(params.backup))
      ? params.backup
      : null;
  const operations = count(params.operacoes);
  const events = count(params.eventos);

  return (
    <section className="card narrow">
      <h1>Backup restaurado</h1>
      <Notice tone="success">
        Instalação restaurada
        {backup ? ` a partir do backup de ${formatDateTime(backup)}` : ''}. A
        API está reiniciando; aguarde alguns segundos.
      </Notice>
      {params.certificado === 'ausente' ? (
        <Notice tone="error">
          O backup não tinha um certificado utilizável. Envie o certificado A1
          de novo em Configurações antes de emitir.
        </Notice>
      ) : null}
      <ul>
        <li>
          A produção ficou desligada. Antes de ligá-la, decida a numeração em
          Configurações → Numeração.
        </li>
        <li>
          {operations}{' '}
          {operations === 1
            ? 'nota não finalizada passou'
            : 'notas não finalizadas passaram'}{' '}
          para “incerta” e {events}{' '}
          {events === 1 ? 'cancelamento' : 'cancelamentos'} também: nada é
          reenviado, tudo passa por consulta à Sefin (veja Pendências).
        </li>
        <li>
          A credencial do painel recebe um segredo novo quando a API voltar.
        </li>
      </ul>
      <p className="actions">
        <Link className="button primary" href="/configuracoes#numeracao">
          Ir para Configurações
        </Link>
      </p>
    </section>
  );
}
