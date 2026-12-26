import type { FederalDocument } from '@shared/fiscal/federal-document';
import { FEDERAL_DOCUMENT_TYPE } from '@shared/fiscal/federal-document';

import type { DpsInput } from './dps.types';

export function providerDocument(
  contributor: Pick<DpsInput['contributor'], 'cnpj' | 'cpf'>,
): FederalDocument {
  return contributor.cpf
    ? { type: FEDERAL_DOCUMENT_TYPE.CPF, value: contributor.cpf }
    : { type: FEDERAL_DOCUMENT_TYPE.CNPJ, value: contributor.cnpj ?? '' };
}
