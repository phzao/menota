import { sql } from 'drizzle-orm';

import type { Database } from '@shared/db/database.module';
import { nfseSettings } from '@shared/db/schema';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export const NEW_CONFIGURATION_REVISION = sql`gen_random_uuid()`;

// The row lock makes a concurrent settings change wait for this transaction.
export async function isCurrentRevision(
  tx: Transaction,
  revision: string | null,
): Promise<boolean> {
  if (revision === null) return true;

  const [current] = await tx
    .select({ revision: nfseSettings.configurationRevision })
    .from(nfseSettings)
    .for('share');
  return current?.revision === revision;
}

// Read under the same lock, so the series cannot change before the commit.
export async function isConfiguredSeries(
  tx: Transaction,
  series: string,
): Promise<boolean> {
  const [current] = await tx
    .select({ series: nfseSettings.dpsSeries })
    .from(nfseSettings)
    .for('share');
  return current?.series === series;
}
