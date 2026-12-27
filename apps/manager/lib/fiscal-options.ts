export interface Option {
  value: string;
  label: string;
}

export const SIMPLE_NATIONAL_ME_EPP = '3';
export const NO_TAX_TOTAL_INDICATOR = '0';

export const SIMPLE_NATIONAL_OPTIONS: Option[] = [
  { value: '1', label: 'Não optante pelo Simples Nacional' },
  { value: '2', label: 'MEI' },
  { value: SIMPLE_NATIONAL_ME_EPP, label: 'ME/EPP do Simples Nacional' },
];

export const SIMPLE_NATIONAL_TAX_REGIMES: Option[] = [
  {
    value: '1',
    label: 'Tributos federais e ISS apurados pelo Simples Nacional',
  },
  {
    value: '2',
    label: 'Federais pelo Simples Nacional; ISS fora dele (na NFS-e)',
  },
  { value: '3', label: 'Federais e ISS fora do Simples Nacional' },
];

export const SPECIAL_REGIMES: Option[] = [
  { value: '0', label: 'Nenhum' },
  { value: '1', label: 'Ato cooperado (cooperativa)' },
  { value: '2', label: 'Estimativa' },
  { value: '3', label: 'Microempresa municipal' },
  { value: '4', label: 'Notário ou registrador' },
  { value: '5', label: 'Profissional autônomo' },
  { value: '6', label: 'Sociedade de profissionais' },
];

export const ISS_TAXATION: Option[] = [
  { value: '1', label: 'Operação tributável' },
  { value: '2', label: 'Imunidade' },
  { value: '3', label: 'Exportação de serviço' },
  { value: '4', label: 'Não incidência' },
];

export const ISS_WITHHOLDING: Option[] = [
  { value: '1', label: 'Não retido' },
  { value: '2', label: 'Retido pelo tomador' },
  { value: '3', label: 'Retido pelo intermediário' },
];

export function optionLabel(
  options: readonly Option[],
  value: string | null,
): string {
  return (
    options.find((option) => option.value === value)?.label ?? value ?? '—'
  );
}
