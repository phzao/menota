import type { ValidationDetail } from './api-types';

export type FieldErrors = Record<string, string>;

interface KnownProblem {
  field: string;
  message: string;
}

const KNOWN_PROBLEMS: Record<string, KnownProblem> = {
  'Issuer profile requires document, municipality, Simples option and special regime':
    {
      field: 'document',
      message:
        'Preencha CPF/CNPJ, município, opção pelo Simples e regime especial.',
    },
  'NFSE_ISSUER_DOCUMENT is invalid': {
    field: 'document',
    message: 'CPF/CNPJ inválido (confira os dígitos verificadores).',
  },
  'Invalid issuer municipality code': {
    field: 'municipalityCode',
    message: 'Código IBGE do município inválido (7 dígitos).',
  },
  'Issuer tax regime is missing': {
    field: 'specialRegime',
    message: 'Escolha o regime especial de tributação.',
  },
  'CPF issuer cannot use Simples Nacional settings': {
    field: 'simpleNationalOption',
    message: 'Emissor com CPF não pode usar opções do Simples Nacional.',
  },
  'Issuer Simples Nacional tax regime is required': {
    field: 'simpleNationalTaxRegime',
    message: 'Escolha o regime de apuração do Simples Nacional.',
  },
  'Specify exactly one of totalTaxPercentage or totalTaxIndicator': {
    field: 'taxTotal',
    message: 'Informe o percentual de tributos ou o indicador, um dos dois.',
  },
  'totalTaxIndicator is not allowed for ME/EPP Simples Nacional contributors; use totalTaxPercentage':
    {
      field: 'taxTotal',
      message:
        'Empresa ME/EPP do Simples deve informar o percentual de tributos.',
    },
  'totalTaxPercentage requires a Simples Nacional contributor': {
    field: 'taxTotal',
    message:
      'O percentual de tributos só vale para ME/EPP do Simples; use o indicador.',
  },
};

const INVALID_FIELD = 'Valor inválido.';

export function fieldErrors(details: readonly ValidationDetail[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const detail of details) {
    const known = KNOWN_PROBLEMS[detail.message];
    const field = known?.field ?? detail.path.split('.').pop() ?? detail.path;
    errors[field] ??= known?.message ?? INVALID_FIELD;
  }
  return errors;
}
