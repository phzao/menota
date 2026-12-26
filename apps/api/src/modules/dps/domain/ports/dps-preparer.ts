import type { NfseSnapshot } from '@shared/settings/nfse-settings.port';

import type { PreparedDps } from '../dps.types';

export const DPS_PREPARER = 'DPS_PREPARER';

export interface DpsPreparer {
  prepare(source: unknown, snapshot: NfseSnapshot): Promise<PreparedDps>;
}
