import { Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';

import { NfseEnvironment } from '@config/app-config';

import { DatabaseConnection } from '@shared/db/database.module';
import { nfseOperations } from '@shared/db/schema';

import { ISSUANCE_STATE } from '@modules/issuance/domain/issuance.types';

import { AuthorizedIssuanceReader } from '../domain/ports/authorized-issuance.reader';

@Injectable()
export class DrizzleAuthorizedIssuanceReader implements AuthorizedIssuanceReader {
  constructor(private readonly connection: DatabaseConnection) {}

  async hasAuthorizedIssuance(
    environment: NfseEnvironment,
    contributorIds: readonly string[],
  ): Promise<boolean> {
    if (contributorIds.length === 0) return false;

    const rows = await this.connection.db
      .select({ id: nfseOperations.id })
      .from(nfseOperations)
      .where(
        and(
          eq(nfseOperations.environment, environment),
          eq(nfseOperations.state, ISSUANCE_STATE.AUTHORIZED),
          inArray(nfseOperations.contributorId, [...contributorIds]),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
}
