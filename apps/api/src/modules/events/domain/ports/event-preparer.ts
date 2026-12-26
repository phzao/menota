import type { FederalDocument } from '@shared/fiscal/federal-document';
import type { NfseSnapshot } from '@shared/settings/nfse-settings.port';

import type { CancelInput } from '../events.types';

export const EVENT_PREPARER = 'EVENT_PREPARER';

export interface CancellationPreparation {
  accessKey: string;
  author: FederalDocument;
  reason: CancelInput;
}

export interface PreparedEvent {
  signedXml: string;
  sha256: string;
}

export interface EventPreparer {
  prepare(
    input: CancellationPreparation,
    snapshot: NfseSnapshot,
  ): Promise<PreparedEvent>;
}
