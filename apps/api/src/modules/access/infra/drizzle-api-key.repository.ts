import { Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import {
  API_KEY_KIND,
  effectivePermissions,
  toApiKeyKind,
} from '@shared/access/permissions';
import { DatabaseConnection } from '@shared/db/database.module';
import { nfseApiKeys } from '@shared/db/schema';

import {
  ApiKeyRecord,
  ApiKeySummary,
  IntegrationSecretRotation,
  NewApiKey,
  SecretRotation,
} from '../domain/access.types';
import { ApiKeyRepository } from '../domain/ports/api-key.repository';

function toRecord(row: typeof nfseApiKeys.$inferSelect): ApiKeyRecord {
  return {
    id: row.id,
    keyId: row.keyId,
    secretMac: row.secretMac,
    secretVersion: row.secretVersion,
    kind: toApiKeyKind(row.kind),
    contributorIds: row.contributorIds,
    permissions: effectivePermissions(row.permissions, row.isOperator),
    isOperator: row.isOperator,
    revokedAt: row.revokedAt,
  };
}

@Injectable()
export class DrizzleApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly connection: DatabaseConnection) {}

  async findByKeyId(keyId: string): Promise<ApiKeyRecord | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseApiKeys)
      .where(eq(nfseApiKeys.keyId, keyId))
      .limit(1);

    return rows[0] ? toRecord(rows[0]) : null;
  }

  async findPanelKey(): Promise<ApiKeyRecord | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseApiKeys)
      .where(eq(nfseApiKeys.kind, API_KEY_KIND.PANEL))
      .limit(1);

    return rows[0] ? toRecord(rows[0]) : null;
  }

  async rotateSecret(rotation: SecretRotation): Promise<void> {
    await this.connection.db
      .update(nfseApiKeys)
      .set({
        secretMac: rotation.secretMac,
        secretVersion: rotation.secretVersion,
        revokedAt: null,
      })
      .where(eq(nfseApiKeys.id, rotation.id));
  }

  // Unlike the panel rotation, this one never brings a revoked key back.
  async rotateIntegrationSecret(
    rotation: IntegrationSecretRotation,
  ): Promise<boolean> {
    const rows = await this.connection.db
      .update(nfseApiKeys)
      .set({
        secretMac: rotation.secretMac,
        secretVersion: rotation.secretVersion,
      })
      .where(
        and(
          eq(nfseApiKeys.keyId, rotation.keyId),
          eq(nfseApiKeys.kind, API_KEY_KIND.INTEGRATION),
          isNull(nfseApiKeys.revokedAt),
        ),
      )
      .returning({ id: nfseApiKeys.id });

    return rows.length > 0;
  }

  async activeSecretVersions(): Promise<string[]> {
    const rows = await this.connection.db
      .selectDistinct({ version: nfseApiKeys.secretVersion })
      .from(nfseApiKeys)
      .where(isNull(nfseApiKeys.revokedAt));

    return rows.map((row) => row.version);
  }

  async add(key: NewApiKey): Promise<void> {
    await this.connection.db.insert(nfseApiKeys).values({
      keyId: key.keyId,
      secretMac: key.secretMac,
      secretVersion: key.secretVersion,
      kind: key.kind,
      contributorIds: key.contributorIds,
      permissions: [...key.permissions],
      isOperator: key.isOperator,
    });
  }

  async revoke(keyId: string): Promise<boolean> {
    const rows = await this.connection.db
      .update(nfseApiKeys)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(and(eq(nfseApiKeys.keyId, keyId), isNull(nfseApiKeys.revokedAt)))
      .returning({ id: nfseApiKeys.id });

    return rows.length > 0;
  }

  async listIntegrationKeys(contributorId: string): Promise<ApiKeySummary[]> {
    const rows = await this.connection.db
      .select()
      .from(nfseApiKeys)
      .where(
        and(
          eq(nfseApiKeys.kind, API_KEY_KIND.INTEGRATION),
          sql`${nfseApiKeys.contributorIds} @> ${JSON.stringify([contributorId])}::jsonb`,
        ),
      )
      .orderBy(desc(nfseApiKeys.createdAt));

    return rows.map((row) => ({
      keyId: row.keyId,
      permissions: effectivePermissions(row.permissions, row.isOperator),
      isOperator: row.isOperator,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt,
    }));
  }
}
