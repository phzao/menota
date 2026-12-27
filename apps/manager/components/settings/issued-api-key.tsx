export function IssuedApiKey({ apiKey }: { apiKey: string }) {
  return (
    <div className="notice notice-warning">
      <p>
        <strong>Copie agora:</strong> esta chave não será mostrada de novo.
      </p>
      <code className="secret">{apiKey}</code>
    </div>
  );
}
