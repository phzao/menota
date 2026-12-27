import {
  INSCRIPTION_TYPE_CODE,
  paddedInscription,
} from '@shared/fiscal/federal-document';
import { DPS_ID_PREFIX } from '@shared/fiscal/fiscal-codes';

import type { DpsInput } from './dps.types';
import { providerDocument } from './provider-document';

const SERIES_LENGTH = 5;
const NUMBER_LENGTH = 15;
const ZERO = '0';

export function createDpsIdentifier(
  input: Pick<
    DpsInput,
    'municipalityCode' | 'contributor' | 'series' | 'number'
  >,
): string {
  const document = providerDocument(input.contributor);

  return [
    DPS_ID_PREFIX,
    input.municipalityCode,
    INSCRIPTION_TYPE_CODE[document.type],
    paddedInscription(document),
    input.series.padStart(SERIES_LENGTH, ZERO),
    input.number.padStart(NUMBER_LENGTH, ZERO),
  ].join('');
}
