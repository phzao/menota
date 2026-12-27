import type { NfseEnvironment } from '@config/app-config';

export const AUTHORIZED_ISSUANCE_READER = 'AUTHORIZED_ISSUANCE_READER';

export interface AuthorizedIssuanceReader {
  hasAuthorizedIssuance(
    environment: NfseEnvironment,
    contributorIds: readonly string[],
  ): Promise<boolean>;
}
