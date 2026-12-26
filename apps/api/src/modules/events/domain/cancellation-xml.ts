import type { NfseEnvironment } from '@config/app-config';

import type { FederalDocument } from '@shared/fiscal/federal-document';
import { documentElementName } from '@shared/fiscal/federal-document';
import { ENVIRONMENT_CODE } from '@shared/fiscal/fiscal-codes';
import { NFSE_NAMESPACE } from '@shared/xml/safe-xml';
import { group, tag, XML_DECLARATION } from '@shared/xml/xml-text';

import type { LayoutVersion } from '@modules/dps/domain/layout';

import type { CancelInput } from './events.types';
import { EVENT_TYPE } from './events.types';

export const EVENT_APPLICATION_VERSION = 'me-nota-1.0';
export const CANCELLATION_SIGNED_ELEMENT = 'infPedReg';

const REQUEST_ID_PREFIX = 'PRE';
const CONFIRMED_EVENT_ID_PREFIX = 'EVT';
const FIRST_EVENT_SEQUENCE = '001';
const CANCELLATION_DESCRIPTION = 'Cancelamento de NFS-e';
const AUTHOR_ELEMENT_SUFFIX = 'Autor';

export interface CancellationRequest {
  accessKey: string;
  author: FederalDocument;
  environment: NfseEnvironment;
  layoutVersion: LayoutVersion;
  reason: CancelInput;
  eventTime: string;
}

export function cancellationRequestId(accessKey: string): string {
  return `${REQUEST_ID_PREFIX}${accessKey}${EVENT_TYPE.CANCELLATION}`;
}

export function confirmedCancellationId(accessKey: string): string {
  return `${CONFIRMED_EVENT_ID_PREFIX}${accessKey}${EVENT_TYPE.CANCELLATION}${FIRST_EVENT_SEQUENCE}`;
}

export function buildCancellationRequestXml(
  request: CancellationRequest,
): string {
  const cancellation = group(
    `e${EVENT_TYPE.CANCELLATION}`,
    tag('xDesc', CANCELLATION_DESCRIPTION),
    tag('cMotivo', request.reason.reasonCode),
    tag('xMotivo', request.reason.reason),
  );

  const info = [
    tag('tpAmb', ENVIRONMENT_CODE[request.environment]),
    tag('verAplic', EVENT_APPLICATION_VERSION),
    tag('dhEvento', request.eventTime),
    tag(
      documentElementName(request.author.type, AUTHOR_ELEMENT_SUFFIX),
      request.author.value,
    ),
    tag('chNFSe', request.accessKey),
    cancellation,
  ].join('');

  const id = cancellationRequestId(request.accessKey);

  return `${XML_DECLARATION}<pedRegEvento xmlns="${NFSE_NAMESPACE}" versao="${request.layoutVersion}"><infPedReg Id="${id}">${info}</infPedReg></pedRegEvento>`;
}
