import type { FederalDocument } from '@shared/fiscal/federal-document';
import { documentElementName } from '@shared/fiscal/federal-document';
import { ENVIRONMENT_CODE } from '@shared/fiscal/fiscal-codes';
import { NFSE_NAMESPACE } from '@shared/xml/safe-xml';
import { group, optionalTag, tag, XML_DECLARATION } from '@shared/xml/xml-text';

import {
  DESTINATION_IS_TAKER,
  ISSUER_IS_PROVIDER,
  NO_TAX_TOTAL_INDICATOR,
  REGULAR_INVOICE_PURPOSE,
} from './dps.constants';
import type { DpsInput } from './dps.types';
import { createDpsIdentifier } from './dps-identifier';
import type { LayoutProfile } from './layout';
import { layoutVersion, usesNt009Groups } from './layout';
import { providerDocument } from './provider-document';

function substitutionXml(substitution: DpsInput['substitution']): string {
  if (!substitution) return '';

  return group(
    'subst',
    tag('chSubstda', substitution.accessKey),
    tag('cMotivo', substitution.reasonCode),
    optionalTag('xMotivo', substitution.reason),
  );
}

function documentTag(document: FederalDocument): string {
  return tag(documentElementName(document.type), document.value);
}

function providerXml(contributor: DpsInput['contributor']): string {
  const taxRegime = group(
    'regTrib',
    tag('opSimpNac', contributor.simpleNationalOption),
    optionalTag('regApTribSN', contributor.simpleNationalTaxRegime),
    tag('regEspTrib', contributor.specialRegime),
  );

  return group(
    'prest',
    documentTag(providerDocument(contributor)),
    optionalTag('IM', contributor.municipalRegistration),
    taxRegime,
  );
}

function takerXml(taker: DpsInput['taker']): string {
  if (!taker) return '';

  const document = taker.cnpj
    ? tag('CNPJ', taker.cnpj)
    : tag('CPF', taker.cpf ?? '');

  return group('toma', document, tag('xNome', taker.name));
}

function serviceXml(
  service: DpsInput['service'],
  profile: LayoutProfile,
): string {
  return group(
    'serv',
    group('locPrest', tag('cLocPrestacao', service.providedAtMunicipalityCode)),
    group(
      'cServ',
      tag('cTribNac', service.nationalTaxCode),
      usesNt009Groups(profile) ? optionalTag('cNBS', service.nbs) : '',
      tag('xDescServ', service.description),
      usesNt009Groups(profile) ? '' : optionalTag('cNBS', service.nbs),
    ),
  );
}

function totalTaxXml(values: DpsInput['values']): string {
  const total =
    values.totalTaxPercentage !== undefined
      ? tag('pTotTribSN', values.totalTaxPercentage)
      : tag('indTotTrib', values.totalTaxIndicator ?? NO_TAX_TOTAL_INDICATOR);

  return group('totTrib', total);
}

function valuesXml(values: DpsInput['values']): string {
  const municipalTax = group(
    'tribMun',
    tag('tribISSQN', values.issTaxation),
    tag('tpRetISSQN', values.issWithheld),
  );

  return group(
    'valores',
    group('vServPrest', tag('vServ', values.serviceAmount)),
    group('trib', municipalTax, totalTaxXml(values)),
  );
}

function headerXml(input: DpsInput, profile: LayoutProfile): string {
  return [
    tag('tpAmb', ENVIRONMENT_CODE[input.environment]),
    tag('dhEmi', input.issuedAt),
    tag('verAplic', input.applicationVersion),
    tag('serie', BigInt(input.series).toString()),
    tag('nDPS', BigInt(input.number).toString()),
    tag('dCompet', input.competenceDate),
    tag('tpEmit', ISSUER_IS_PROVIDER),
    usesNt009Groups(profile) ? tag('finNFSe', REGULAR_INVOICE_PURPOSE) : '',
    tag('cLocEmi', input.municipalityCode),
  ].join('');
}

function destinationXml(profile: LayoutProfile): string {
  return usesNt009Groups(profile) ? tag('indDest', DESTINATION_IS_TAKER) : '';
}

export function buildDpsXml(input: DpsInput, profile: LayoutProfile): string {
  const id = createDpsIdentifier(input);
  const info = [
    headerXml(input, profile),
    substitutionXml(input.substitution),
    providerXml(input.contributor),
    takerXml(input.taker),
    destinationXml(profile),
    serviceXml(input.service, profile),
    valuesXml(input.values),
  ].join('');

  return `${XML_DECLARATION}<DPS xmlns="${NFSE_NAMESPACE}" versao="${layoutVersion(profile)}"><infDPS Id="${id}">${info}</infDPS></DPS>`;
}
