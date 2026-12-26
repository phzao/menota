import type { Element, Node } from '@xmldom/xmldom';

import { DomainError } from '@shared/errors/domain-error';
import { AUTHORIZED_NFSE_ID_PREFIX } from '@shared/fiscal/fiscal-codes';
import {
  isElement,
  NFSE_NAMESPACE,
  parseXml,
  XmlParseError,
} from '@shared/xml/safe-xml';

const MAX_AUTHORIZED_XML_BYTES = 1048576;

export const DANFSE_ERROR = {
  INVALID_AUTHORIZED_XML: 'invalid_authorized_xml',
  DOCUMENT_KEY_MISMATCH: 'document_key_mismatch',
  LAYOUT_OVERFLOW: 'layout_overflow',
} as const;

export type DanfseErrorCode = (typeof DANFSE_ERROR)[keyof typeof DANFSE_ERROR];

export class DanfseError extends DomainError<DanfseErrorCode> {
  constructor(code: DanfseErrorCode) {
    super(code);
  }
}

const INVALID_DOCUMENT_CODES: ReadonlySet<DanfseErrorCode> = new Set([
  DANFSE_ERROR.INVALID_AUTHORIZED_XML,
  DANFSE_ERROR.DOCUMENT_KEY_MISMATCH,
]);

export function isInvalidAuthorizedDocument(
  error: unknown,
): error is DanfseError {
  return error instanceof DanfseError && INVALID_DOCUMENT_CODES.has(error.code);
}

export interface DanfseData {
  accessKey: string;
  environment: 'production' | 'homologation';
  municipality: string;
  number: string;
  competence: string;
  processedAt: string;
  dpsNumber: string;
  series: string;
  issuedAt: string;
  issuer: string;
  status: string;
  purpose: string;
  provider: PersonData;
  taker: PersonData | null;
  recipient: PersonData | null;
  intermediary: PersonData | null;
  service: Field[];
  serviceDescription: string;
  municipalTaxes: Field[];
  federalTaxes: Field[];
  ibsCbsTaxes: Field[];
  totals: Field[];
  additionalInformation: string;
}

export interface Field {
  label: string;
  value: string;
}
export interface PersonData {
  fields: Field[];
}

const children = (node: Node, name: string): Element | null => {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (isElement(child) && child.localName === name) return child;
  }
  return null;
};

const path = (node: Node | null, ...names: string[]): Element | null => {
  let current: Element | null = null;
  let parent = node;

  for (const name of names) {
    if (!parent) return null;
    current = children(parent, name);
    parent = current;
  }

  return current;
};

const value = (node: Node | null, ...names: string[]): string =>
  (path(node, ...names)?.textContent ?? '').trim();
const first = (node: Node | null, names: string[]): string => {
  for (const name of names) {
    const result = value(node, ...name.split('/'));
    if (result) return result;
  }
  return '';
};

const fields = (
  node: Node | null,
  entries: ReadonlyArray<readonly [string, string[]]>,
): Field[] =>
  entries
    .map(([label, paths]) => ({ label, value: first(node, paths) }))
    .filter((field) => field.value.length > 0);

const identity = (node: Node | null): PersonData | null => {
  if (!node) return null;
  const address = path(node, 'end');
  const result = fields(node, [
    ['CNPJ / CPF / NIF', ['CNPJ', 'CPF', 'NIF']],
    ['Inscrição municipal', ['IM']],
    ['Telefone', ['fone']],
    ['Nome / Nome empresarial', ['xNome']],
    ['E-mail', ['email']],
    ['Simples Nacional', ['regTrib/opSimpNac']],
    ['Regime de apuração pelo SN', ['regTrib/regApTribSN']],
  ]);
  result.push(
    ...fields(address, [
      ['Município / UF', ['endNac/cMun', 'endExt/xCidade']],
      ['CEP', ['endNac/CEP', 'endExt/cEndPost']],
      ['Logradouro', ['xLgr']],
      ['Número', ['nro']],
      ['Complemento', ['xCpl']],
      ['Bairro', ['xBairro']],
    ]),
  );
  return { fields: result };
};

function parseDocument(xml: string): Element {
  try {
    const root = parseXml(xml, MAX_AUTHORIZED_XML_BYTES).documentElement;
    const isNfse =
      root?.localName === 'NFSe' && root.namespaceURI === NFSE_NAMESPACE;

    if (!root || !isNfse) {
      throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);
    }

    return root;
  } catch (error) {
    if (error instanceof XmlParseError)
      throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);
    throw error;
  }
}

export function parseDanfseXml(
  xml: string,
  expectedAccessKey: string,
): DanfseData {
  const root = parseDocument(xml);
  const info = children(root, 'infNFSe');
  if (!info) throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);

  const rawId = info.getAttribute('Id') ?? '';
  const keyMatches =
    rawId.startsWith(AUTHORIZED_NFSE_ID_PREFIX) &&
    rawId.slice(AUTHORIZED_NFSE_ID_PREFIX.length) === expectedAccessKey;
  if (!keyMatches) throw new DanfseError(DANFSE_ERROR.DOCUMENT_KEY_MISMATCH);

  const dps = path(info, 'DPS', 'infDPS');
  if (!dps) throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);

  const environment = value(dps, 'tpAmb');
  if (environment !== '1' && environment !== '2')
    throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);
  const provider = identity(path(dps, 'prest'));
  if (!provider) throw new DanfseError(DANFSE_ERROR.INVALID_AUTHORIZED_XML);
  const serv = path(dps, 'serv');
  const amounts = path(dps, 'valores');
  const municipal = path(amounts, 'trib', 'tribMun');
  const federal = path(amounts, 'trib', 'tribFed');
  const reform = path(dps, 'IBSCBS');
  const totals = path(info, 'valores');
  return {
    accessKey: expectedAccessKey,
    environment: environment === '1' ? 'production' : 'homologation',
    municipality: first(info, ['emit/enderNac/xLocEmi', 'cLocIncid']),
    number: value(info, 'nNFSe'),
    competence: value(dps, 'dCompet'),
    processedAt: value(info, 'dhProc'),
    dpsNumber: value(dps, 'nDPS'),
    series: value(dps, 'serie'),
    issuedAt: value(dps, 'dhEmi'),
    issuer: value(dps, 'tpEmit'),
    status: value(info, 'cStat'),
    purpose: first(reform, ['finNFSe']),
    provider,
    taker: identity(path(dps, 'toma')),
    recipient: identity(path(reform, 'dest')),
    intermediary: identity(path(dps, 'interm')),
    service: fields(serv, [
      ['Código nacional', ['cServ/cTribNac']],
      ['Código municipal', ['cServ/cTribMun']],
      ['NBS', ['cServ/cNBS']],
      ['Município da prestação', ['locPrest/cLocPrestacao']],
    ]),
    serviceDescription: first(serv, ['cServ/xDescServ']),
    municipalTaxes: fields(municipal, [
      ['Tributação ISSQN', ['tribISSQN']],
      ['Retenção ISSQN', ['tpRetISSQN']],
      ['Benefício municipal', ['BM/tpBM']],
      ['Alíquota', ['pAliq']],
      ['Base de cálculo', ['vBC']],
      ['ISSQN apurado', ['vISSQN']],
    ]),
    federalTaxes: fields(federal, [
      ['IRRF', ['vRetIRRF']],
      ['PIS', ['piscofins/vPis']],
      ['COFINS', ['piscofins/vCofins']],
      ['CSLL', ['vRetCSLL']],
      ['Contribuição previdenciária', ['vRetCP']],
    ]),
    ibsCbsTaxes: fields(reform, [
      ['CST', ['cst']],
      ['Classificação tributária', ['cClassTrib']],
      ['Indicador operação', ['cIndOp']],
      ['Finalidade', ['finNFSe']],
    ]),
    totals: fields(totals ?? amounts, [
      ['Valor dos serviços', ['vServPrest/vServ', 'vServ']],
      ['Valor líquido', ['vLiq', 'vLiqNFSe']],
      ['Retenções', ['vRet']],
      ['ISSQN', ['vISSQN']],
      ['IBS', ['IBSCBS/vIBSTot']],
      ['CBS', ['IBSCBS/vCBSTot']],
    ]),
    additionalInformation: first(dps, ['infAdic/xInfComp', 'infAdic/infCpl']),
  };
}
