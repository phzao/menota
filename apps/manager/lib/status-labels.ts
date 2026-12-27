import type {
  ClockAssessment,
  ProductionCondition,
  RevocationStatus,
} from './api-types';

export const REVOCATION_LABELS: Record<RevocationStatus, string> = {
  unchecked: 'Revogação ainda não verificada',
  good: 'Não revogado (lista da autoridade conferida)',
  revoked: 'REVOGADO — não pode ser usado',
  stale: 'Lista de revogação vencida; aguardando nova verificação',
};

export const PRODUCTION_CONDITION_LABELS: Record<ProductionCondition, string> =
  {
    certificate_valid: 'Certificado válido',
    certificate_not_revoked: 'Certificado conferido como não revogado',
    production_sefin_confirmed: 'Sefin de produção aceitou este certificado',
    fiscal_profile_complete: 'Dados da empresa completos',
    clock_within_policy: 'Relógio do computador dentro do limite',
    numbering_decided: 'Numeração decidida após a restauração',
  };

const SECONDS_PER_MINUTE = 60;

function skewText(skewSeconds: number | null): string {
  if (skewSeconds === null) return '';
  const skew = Math.abs(skewSeconds);
  return skew >= SECONDS_PER_MINUTE
    ? ` (${Math.round(skew / SECONDS_PER_MINUTE)} min de diferença)`
    : ` (${Math.round(skew)} s de diferença)`;
}

export function clockLabel(clock: ClockAssessment): string {
  const amount = skewText(clock.skewSeconds);
  switch (clock.status) {
    case 'unknown':
      return 'Ainda não medido (é medido a cada resposta da Sefin)';
    case 'ok':
      return `Em dia${amount}`;
    case 'warning':
      return `Atenção: relógio diferente da Sefin${amount}`;
    case 'blocked':
      return `Emissão bloqueada: acerte o relógio do computador${amount}`;
  }
}
