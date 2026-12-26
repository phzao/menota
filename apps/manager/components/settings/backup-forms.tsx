import type { ReturnPath } from '@/lib/return-path';

export function BackupExportForm() {
  return (
    <form method="post" action="/configuracoes/backup" className="form">
      <label className="field">
        Senha do backup (mínimo 12 caracteres)
        <input
          type="password"
          name="password"
          minLength={12}
          autoComplete="new-password"
          required
        />
      </label>
      <label className="field">
        Repita a senha
        <input
          type="password"
          name="passwordConfirmation"
          minLength={12}
          autoComplete="new-password"
          required
        />
      </label>
      <p className="hint">
        O arquivo leva o banco, o certificado, as configurações e os segredos
        desta instalação, cifrados com esta senha. A senha não é guardada em
        lugar nenhum: sem ela, o backup não abre.
      </p>
      <button type="submit" className="primary">
        Baixar backup
      </button>
    </form>
  );
}

export function RestoreForm({ returnTo }: { returnTo: ReturnPath }) {
  return (
    <form
      method="post"
      action="/configuracoes/restaurar"
      encType="multipart/form-data"
      className="form"
    >
      <input type="hidden" name="returnTo" value={returnTo} />
      <label className="field">
        Arquivo de backup (.menota)
        <input type="file" name="backup" accept=".menota" required />
      </label>
      <label className="field">
        Senha do backup
        <input type="password" name="password" autoComplete="off" required />
      </label>
      <label className="inline">
        <input type="checkbox" name="confirm" required /> Entendo que a
        restauração substitui empresa, certificado, serviços, credenciais e
        notas desta instalação.
      </label>
      <p className="hint">
        Só funciona numa instalação nova: sem empresa, certificado, serviços,
        chaves de integração ou notas. Notas que estavam em andamento no backup
        passam para “incerta” e são consultadas na Sefin; a produção volta
        desligada até a decisão sobre a numeração.
      </p>
      <button type="submit" className="danger">
        Restaurar backup
      </button>
    </form>
  );
}
