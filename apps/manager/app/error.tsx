'use client';

export default function ErrorPage({
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <section className="card">
      <h1>Algo deu errado</h1>
      <p>
        O painel encontrou um erro inesperado. Nenhuma nota foi enviada por
        causa dele.
      </p>
      <button type="button" className="primary" onClick={() => retry()}>
        Tentar de novo
      </button>
    </section>
  );
}
