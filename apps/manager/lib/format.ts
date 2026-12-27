const CPF_LENGTH = 11;
const CNPJ_LENGTH = 14;
const SECONDS_PER_DAY = 86_400;
const MS_PER_SECOND = 1000;

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const moneyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function onlyDocumentCharacters(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function formatDocument(value: string): string {
  const raw = onlyDocumentCharacters(value);
  if (raw.length === CPF_LENGTH) {
    return raw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  if (raw.length === CNPJ_LENGTH) {
    return raw.replace(
      /^([0-9A-Z]{2})([0-9A-Z]{3})([0-9A-Z]{3})([0-9A-Z]{4})(\d{2})$/,
      '$1.$2.$3/$4-$5',
    );
  }
  return value;
}

export function formatDate(iso: string | null): string {
  return iso ? dateFormatter.format(new Date(iso)) : '—';
}

export function formatDateTime(iso: string | null): string {
  return iso ? dateTimeFormatter.format(new Date(iso)) : '—';
}

export function formatMoney(amount: string | null): string {
  return amount === null ? '—' : moneyFormatter.format(Number(amount));
}

export function daysUntil(iso: string, now: Date): number {
  return Math.floor(
    (new Date(iso).getTime() - now.getTime()) /
      (SECONDS_PER_DAY * MS_PER_SECOND),
  );
}

export function environmentLabel(environment: string): string {
  return environment === 'production' ? 'Produção' : 'Homologação';
}

const PERCENTAGE_INPUT = /^(\d{1,2})(?:[.,](\d{1,2}))?$/;
const DECIMALS = 2;

export function normalizePercentage(value: string): string {
  const match = PERCENTAGE_INPUT.exec(value.trim());
  if (!match) return value.trim();
  const [, integer, fraction = ''] = match;
  return `${integer}.${fraction.padEnd(DECIMALS, '0')}`;
}
