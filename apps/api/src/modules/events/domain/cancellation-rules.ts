import { sha256Hex } from '@shared/crypto/sha256';
import type { FederalDocument } from '@shared/fiscal/federal-document';
import { NFSE_ACCESS_KEY_PATTERN } from '@shared/fiscal/fiscal-codes';

import type { IssuanceOperation } from '@modules/issuance/domain/issuance.types';
import { ISSUANCE_STATE } from '@modules/issuance/domain/issuance.types';

import type { CancelInput } from './events.types';

export interface CancellationHashInput {
  operationId: string;
  input: CancelInput;
  author: FederalDocument;
}

export function cancellableAccessKey(
  operation: Pick<IssuanceOperation, 'state' | 'nfseAccessKey'>,
): string | null {
  const accessKey = operation.nfseAccessKey;
  const cancellable =
    operation.state === ISSUANCE_STATE.AUTHORIZED &&
    accessKey !== null &&
    NFSE_ACCESS_KEY_PATTERN.test(accessKey);

  return cancellable ? accessKey : null;
}

export function cancellationRequestHash(
  request: CancellationHashInput,
): string {
  return sha256Hex(
    JSON.stringify({
      operationId: request.operationId,
      input: request.input,
      author: request.author,
    }),
  );
}

export function legacyCancellationRequestHash(
  request: Omit<CancellationHashInput, 'author'>,
): string {
  return sha256Hex(
    JSON.stringify({
      operationId: request.operationId,
      input: request.input,
    }),
  );
}

export function isSignedEventIntact(event: {
  signedXml: string;
  signedXmlHash: string;
}): boolean {
  return sha256Hex(event.signedXml) === event.signedXmlHash;
}
