const ERROR_MESSAGES: Record<string, string> = {
  api_unreachable:
    'A API do me-nota não respondeu. Confira se os containers estão rodando (docker compose ps).',
  api_timeout:
    'A API demorou demais para responder. A operação pode ter continuado. Confira o resultado antes de repetir.',
  panel_misconfigured:
    'O endereço da API configurado no painel (ME_NOTA_API_URL) é inválido.',
  panel_credential_unreadable:
    'O painel não conseguiu ler sua credencial da API. Confira as permissões do volume do painel.',
  panel_credential_unavailable:
    'O painel ainda não recebeu sua credencial da API. Aguarde a API terminar de iniciar e recarregue.',
  unexpected_response: 'A API respondeu de um jeito inesperado. Tente de novo.',
  invalid_input: 'Alguns campos estão inválidos. Confira os itens marcados.',
  invalid_issuer_profile: 'Os dados da empresa estão incompletos ou inválidos.',
  issuer_document_locked:
    'O CPF/CNPJ não pode mais ser trocado: já existe operação fiscal nesta instalação. Outro emissor exige outra instalação.',
  issuer_not_configured: 'Cadastre a empresa primeiro.',
  settings_managed_by_environment:
    'Esta instalação está em modo servidor: a configuração vem do arquivo .env, não do painel.',
  certificate_rejected: 'O certificado não foi salvo.',
  certificate_not_stored:
    'Não foi possível guardar o certificado no computador (confira o espaço em disco). O certificado anterior continua valendo.',
  invalid_certificate_file:
    'O arquivo enviado não é um certificado .pfx/.p12 legível.',
  invalid_service_template:
    'Com esses dados o serviço geraria uma nota inválida para esta empresa. Confira os campos marcados.',
  service_template_name_taken: 'Já existe um serviço disponível com esse nome.',
  service_template_not_found: 'Serviço não encontrado.',
  missing_permission:
    'A credencial do painel não tem permissão para esta ação.',
  invalid_api_key:
    'A API recusou a credencial do painel. Reinicie a API para que ela grave uma nova.',
  production_not_ready: 'Ainda faltam condições para ligar a produção.',
  production_confirmation_mismatch:
    'O CPF/CNPJ digitado não confere com o da empresa.',
  not_found: 'Não encontrado.',
  not_authorized: 'Esta credencial não tem acesso a este emissor.',
  idempotency_conflict:
    'Este formulário já foi usado em outro pedido. Confira a nota existente antes de começar uma nova.',
  operation_conflict: 'A operação não permite isso no estado atual.',
  invalid_transition:
    'A ação não vale mais para o estado atual. Recarregue a página.',
  rejection_unconfirmed:
    'A resposta da Sefin não permite confirmar a rejeição. Nada foi alterado. Tente de novo mais tarde.',
  authorization_unconfirmed:
    'A Sefin não devolveu uma NFS-e autorizada para esta DPS. Nada foi alterado.',
  authorization_found:
    'A Sefin tem uma autorização para esta DPS, então a rejeição não pode ser confirmada. Use a opção de corrigir para autorizada.',
  not_ready: 'A instalação não está pronta para emitir.',
  certificate_changed:
    'Assinada com o certificado anterior. Resolva em Pendências (transmitir com o atual ou descartar).',
  xml_unavailable: 'O XML só existe para notas autorizadas.',
  service_template_unavailable:
    'O serviço escolhido está desativado. Escolha outro.',
  service_template_changed:
    'O serviço foi alterado depois da revisão. Confira os dados de novo antes de emitir.',
  cancellation_unconfirmed:
    'A Sefin não confirmou o cancelamento. Consulte de novo em alguns minutos.',
  document_invalid:
    'Documento inválido ou incompleto; não foi possível gerá-lo.',
  mismatch: 'Os dados enviados não conferem com o cadastro da empresa.',
  api_key_not_found:
    'Chave não encontrada (ou é a credencial do painel, que não pode ser revogada aqui).',
  backup_password_too_short:
    'A senha do backup precisa ter pelo menos 12 caracteres.',
  backup_password_mismatch: 'As duas senhas não conferem.',
  backup_cannot_open:
    'Não foi possível abrir o backup: senha errada ou arquivo alterado.',
  backup_corrupted: 'O arquivo de backup está danificado ou incompleto.',
  backup_unsupported_format: 'Este arquivo não é um backup do me-nota.',
  backup_incomplete: 'Escolha o arquivo de backup e informe a senha.',
  backup_export_incomplete:
    'Não foi possível montar o backup porque o arquivo de segredos da instalação está ausente ou inválido. Nenhum backup foi gerado.',
  backup_certificate_unusable:
    'O certificado cadastrado não pôde ser aberto, então o backup sairia incompleto. Envie o certificado de novo em Configurações e repita.',
  backup_newer_than_installation:
    'O backup veio de uma versão mais nova do me-nota. Atualize esta instalação antes de restaurar.',
  backup_database_tool_failed:
    'O pg_dump/pg_restore falhou, demorou demais ou não está instalado.',
  backup_database_tool_version:
    'O pg_dump e o pg_restore precisam ser da mesma versão principal do servidor PostgreSQL. Nada foi alterado. Instale as ferramentas da versão correta e tente de novo.',
  installation_not_empty:
    'A restauração só é feita numa instalação nova, sem empresa, certificado, serviços, chaves de integração ou notas.',
  database_has_other_tables:
    'O banco de dados tem tabelas de outro sistema. Por segurança, a restauração só é feita num banco exclusivo do me-nota.',
  restore_safety_backup_failed:
    'Não foi possível guardar uma cópia de segurança antes de restaurar (confira o espaço em disco). Nada foi alterado.',
  restore_failed:
    'A restauração falhou no meio e a API foi parada. Rode "restore:recover" para voltar ao estado anterior e tente de novo.',
  settings_busy:
    'As configurações estão sendo alteradas agora. Aguarde alguns segundos e tente de novo.',
  settings_lock_lost:
    'A conexão com o banco caiu durante a alteração. Confira a configuração atual e tente de novo.',
  restore_in_progress:
    'Um backup está sendo restaurado. Aguarde a API reiniciar e tente de novo.',
  restore_database_busy:
    'O banco de dados está em uso por outro processo. Nada foi alterado. Aguarde e tente de novo.',
  backup_settings_changed:
    'A configuração mudou enquanto o backup era gerado. Nenhum backup foi salvo. Tente de novo.',
  confirmation_required: 'Marque a confirmação para continuar.',
  environment_changed:
    'O ambiente mudou desde a conferência. Confira de novo antes de enviar.',
  series_changed:
    'A série da numeração mudou desde a conferência. Confira de novo antes de enviar.',
  review_expired:
    'A conferência ficou antiga. Confira de novo antes de enviar.',
  series_invalid: 'Série inválida: use de 1 a 5 dígitos, sem zero à esquerda.',
  series_in_use: 'Esta série já foi usada nesta instalação. Escolha outra.',
  series_has_pending_operations:
    'A série atual tem notas incertas ou com atenção. Resolva em Pendências ou escolha uma série nova.',
};

const NOT_READY_REASONS: Record<string, string> = {
  layout_unavailable: 'o leiaute (XSD) deste ambiente não está disponível',
  revocation_unverified:
    'a revogação do certificado ainda não foi conferida (produção exige a lista da autoridade em dia)',
  clock_out_of_sync:
    'o relógio do computador está muito diferente do horário da Sefin',
  environment_changed:
    'o ambiente desta instalação mudou desde que a nota foi assinada',
  production_disabled: 'a produção está desligada',
  configuration_changed:
    'a configuração da empresa mudou durante a emissão; tente de novo',
  alphanumeric_cnpj_unsupported:
    'o leiaute atual da Sefin neste ambiente ainda não aceita CNPJ com letras',
  restore_in_progress:
    'um backup está sendo restaurado; aguarde a API reiniciar',
  series_not_configured: 'a série enviada não é a série configurada',
  substitution_in_progress: 'já existe uma substituição em andamento',
  substitution_authorized: 'a nota já foi substituída',
  manual_rejection_unconfirmed:
    'uma substituição anterior foi marcada como rejeitada manualmente e ainda precisa de confirmação',
  settings_busy:
    'as configurações estão sendo alteradas agora; tente de novo em alguns segundos',
};

const CERTIFICATE_MESSAGES: Record<string, string> = {
  certificate_invalid:
    'O arquivo não abriu com essa senha, ou não é um certificado A1 válido.',
  certificate_key_mismatch: 'A chave privada não corresponde ao certificado.',
  certificate_expired:
    'O certificado está vencido ou ainda não começou a valer.',
  certificate_holder_unverified:
    'O certificado não pertence ao CPF/CNPJ da empresa cadastrada.',
  certificate_usage_not_allowed:
    'O certificado não permite assinatura digital e autenticação de cliente.',
  certificate_chain_untrusted:
    'O certificado não é emitido por uma autoridade da ICP-Brasil.',
  trust_store_invalid:
    'A lista de autoridades ICP-Brasil desta instalação está inválida.',
  certificate_revoked:
    'O certificado foi revogado pela autoridade certificadora.',
  configuration_error: 'Não foi possível ler o certificado nesta instalação.',
};

const SEFIN_MESSAGES: Record<string, string> = {
  E0008:
    'A Sefin considerou o horário de emissão no futuro em relação ao relógio dela. Sincronize o relógio do computador e emita de novo.',
  E0712:
    'Empresa do Simples Nacional (ME/EPP) deve informar o percentual de tributos, não o indicador.',
  E1235: 'O XML da DPS não passou na validação de esquema da Sefin.',
  E2404: 'A Sefin não encontrou essa DPS.',
};

export const CERTIFICATE_CHECKS = [
  { code: 'certificate_invalid', label: 'Abre com a senha informada' },
  {
    code: 'certificate_key_mismatch',
    label: 'Chave privada corresponde ao certificado',
  },
  { code: 'certificate_expired', label: 'Dentro da validade' },
  {
    code: 'certificate_holder_unverified',
    label: 'Pertence ao CPF/CNPJ da empresa',
  },
  {
    code: 'certificate_usage_not_allowed',
    label: 'Permite assinatura e autenticação',
  },
  { code: 'certificate_chain_untrusted', label: 'Emitido pela ICP-Brasil' },
] as const;

export type CheckState = 'passed' | 'failed' | 'not_checked';

const SUCCESS_MESSAGES: Record<string, string> = {
  issuer_saved: 'Empresa salva.',
  certificate_saved: 'Certificado salvo. A instalação voltou para homologação.',
  template_saved: 'Serviço salvo.',
  template_deactivated: 'Serviço desativado.',
  template_reactivated: 'Serviço reativado.',
  production_enabled: 'Produção ligada. As próximas notas têm validade fiscal.',
  restricted_enabled: 'Instalação em homologação.',
  api_key_revoked: 'Chave revogada.',
  panel_rotated: 'Credencial do painel trocada.',
  reconciled: 'Consulta feita.',
  resolved: 'Resolução registrada.',
  transmitted: 'Enviada com o certificado atual.',
  discarded: 'Descartado.',
  rejection_confirmed: 'Rejeição confirmada na Sefin.',
  rejection_corrected: 'Nota corrigida para autorizada.',
  cancellation_requested: 'Pedido de cancelamento enviado.',
  cancellation_synced: 'Cancelamento sincronizado com a Sefin.',
  numbering_decided: 'Numeração salva.',
};

const WHOLE_NUMBER = /^[1-9]\d{0,5}$/;

export function pendingTransmissionsMessage(value: unknown): string | null {
  if (typeof value !== 'string' || !WHOLE_NUMBER.test(value)) return null;
  const current =
    value === '1'
      ? 'Existe 1 transmissão com autorização vigente.'
      : `Existem ${value} transmissões com autorização vigente.`;
  return `Produção desativada. ${current} Transmissões anteriores ainda podem ter seus resultados confirmados.`;
}

export function successMessage(code: string): string | null {
  return SUCCESS_MESSAGES[code] ?? null;
}

export function errorMessage(
  code: string,
  details: readonly { code: string }[] = [],
): string {
  const base = ERROR_MESSAGES[code] ?? `Erro da API: ${code}.`;
  const reasons = details
    .map(
      (detail) =>
        NOT_READY_REASONS[detail.code] ?? CERTIFICATE_MESSAGES[detail.code],
    )
    .filter((reason): reason is string => reason !== undefined);
  return reasons.length > 0 ? `${base} Motivo: ${reasons.join('; ')}.` : base;
}

export function pendingCheckWarning(
  interruptedBy: string | null,
  skipped: Record<string, number>,
): string | null {
  if (interruptedBy) {
    const reason =
      CERTIFICATE_MESSAGES[interruptedBy] ?? NOT_READY_REASONS[interruptedBy];
    return `Não foi possível consultar a Sefin agora. As pendências restantes continuam como estavam.${
      reason ? ` Motivo: ${reason}` : ''
    }`;
  }
  const total = Object.values(skipped).reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  return total === 1
    ? '1 pendência mudou durante a consulta. Recarregue a página para conferir.'
    : `${total} pendências mudaram durante a consulta. Recarregue a página para conferir.`;
}

export function certificateMessage(code: string): string {
  return CERTIFICATE_MESSAGES[code] ?? `Certificado recusado: ${code}.`;
}

export function sefinMessage(code: string, original: string | null): string {
  return SEFIN_MESSAGES[code] ?? original ?? `Código da Sefin ${code}.`;
}

const NOT_FOUND = -1;

function checkState(
  index: number,
  failedCode: string | null,
  failedIndex: number,
): CheckState {
  if (failedCode === null) return 'passed';
  if (failedIndex === NOT_FOUND) return 'not_checked';
  if (index < failedIndex) return 'passed';
  return index === failedIndex ? 'failed' : 'not_checked';
}

export function certificateCheckStates(
  failedCode: string | null,
): { label: string; state: CheckState }[] {
  const failedIndex = CERTIFICATE_CHECKS.findIndex(
    (check) => check.code === failedCode,
  );
  return CERTIFICATE_CHECKS.map((check, index) => ({
    label: check.label,
    state: checkState(index, failedCode, failedIndex),
  }));
}

const DIAGNOSTIC_MESSAGES: Record<string, string> = {
  authenticated_response:
    'A Sefin aceitou o certificado (conexão mTLS confirmada).',
  access_denied: 'A Sefin recusou o acesso com este certificado.',
  request_rejected: 'A Sefin recusou a consulta de teste.',
  government_unavailable: 'A Sefin está indisponível agora. Tente mais tarde.',
  unexpected_response: 'A Sefin respondeu de forma inesperada.',
  tls_validation_failed:
    'Não foi possível validar a conexão segura com a Sefin.',
  network_error:
    'Sem conexão com a Sefin. Confira a internet deste computador.',
};

export function diagnosticMessage(code: string): string {
  return (
    DIAGNOSTIC_MESSAGES[code] ??
    CERTIFICATE_MESSAGES[code] ??
    `Diagnóstico: ${code}.`
  );
}
