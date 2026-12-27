import type { NormalizedIssuance } from '@modules/issuer/domain/issuer-rules';

export const SUMMARY_DESCRIPTION_MAX = 200;
const NFSE_NUMBER = /<nNFSe>\s*(\d{1,20})\s*<\/nNFSe>/;
const TAKER_BLOCK = /<toma>([\s\S]*?)<\/toma>/;
const TAKER_DOCUMENT = /<(?:CNPJ|CPF)>\s*([0-9A-Z]{11,14})\s*<\/(?:CNPJ|CPF)>/;
const TAKER_NAME = /<xNome>([\s\S]*?)<\/xNome>/;
const SERVICE_AMOUNT = /<vServ>\s*([0-9]+(?:\.[0-9]{1,2})?)\s*<\/vServ>/;
const SERVICE_DESCRIPTION = /<xDescServ>([\s\S]*?)<\/xDescServ>/;
const ISSUED_AT = /<dhEmi>\s*([^<]+?)\s*<\/dhEmi>/;
const XML_ENTITIES: ReadonlyMap<string, string> = new Map([
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&apos;', "'"],
  ['&amp;', '&'],
]);
const XML_ENTITY = /&(?:lt|gt|quot|apos|amp);/g;

export interface OperationSummary {
  takerDocument: string | null;
  takerName: string | null;
  serviceAmount: string | null;
  issuedAt: Date | null;
  serviceDescription: string | null;
}

export function truncateDescription(description: string): string {
  return description.length > SUMMARY_DESCRIPTION_MAX
    ? description.slice(0, SUMMARY_DESCRIPTION_MAX)
    : description;
}

function validDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function summaryOfIssuance(
  issuance: NormalizedIssuance,
): OperationSummary {
  const taker = issuance.taker;
  return {
    takerDocument: taker?.cnpj ?? taker?.cpf ?? null,
    takerName: taker?.name ?? null,
    serviceAmount: issuance.values.serviceAmount,
    issuedAt: validDate(issuance.issuedAt),
    serviceDescription: truncateDescription(issuance.service.description),
  };
}

function unescape(text: string): string {
  return text.replace(
    XML_ENTITY,
    (entity) => XML_ENTITIES.get(entity) ?? entity,
  );
}

function capture(pattern: RegExp, xml: string): string | null {
  const value = pattern.exec(xml)?.[1]?.trim();
  return value ? unescape(value) : null;
}

export function nfseNumberOf(xml: string | null): string | null {
  return xml ? capture(NFSE_NUMBER, xml) : null;
}

export function summaryOfDpsXml(xml: string): OperationSummary {
  const taker = TAKER_BLOCK.exec(xml)?.[1] ?? '';
  const description = capture(SERVICE_DESCRIPTION, xml);
  return {
    takerDocument: capture(TAKER_DOCUMENT, taker),
    takerName: capture(TAKER_NAME, taker),
    serviceAmount: capture(SERVICE_AMOUNT, xml),
    issuedAt: validDate(capture(ISSUED_AT, xml)),
    serviceDescription: description ? truncateDescription(description) : null,
  };
}
