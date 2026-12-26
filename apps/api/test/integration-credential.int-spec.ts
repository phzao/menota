import { sql } from 'drizzle-orm';

import { ApiKeyService } from '../src/modules/access/application/api-key.service';

import { authorizedReply } from './support/fakes';
import type { IssuanceTestApp } from './support/issuance-test-app';
import {
  createIssuanceTestApp,
  issuanceInput,
  resetDatabase,
  TEST_CNPJ,
} from './support/issuance-test-app';

let app: IssuanceTestApp;
let apiKeys: ApiKeyService;

beforeAll(async () => {
  app = await createIssuanceTestApp();
  apiKeys = app.module.get(ApiKeyService);
});

afterAll(async () => {
  await app?.module.close();
});

beforeEach(async () => {
  await resetDatabase(app.connection);
  app.gateway.submissions = 0;
});

async function provisioned(): Promise<{ apiKey: string; keyId: string }> {
  const { apiKey } = await apiKeys.provision({
    document: TEST_CNPJ,
    profile: 'operator',
  });
  const stored = await app.connection.db.execute<{ key_id: string }>(
    sql`SELECT key_id FROM nfse_api_keys`,
  );
  return { apiKey, keyId: String(stored.rows[0]?.key_id) };
}

describe('Integration credential rotation', () => {
  it('replaces only the secret', async () => {
    const { apiKey, keyId } = await provisioned();
    const before = await apiKeys.authenticate(apiKey);

    const rotated = await apiKeys.rotateIntegrationKey(keyId);

    expect(rotated).not.toBe(apiKey);
    await expect(apiKeys.authenticate(rotated ?? undefined)).resolves.toEqual(
      before,
    );
    await expect(apiKeys.authenticate(apiKey)).rejects.toMatchObject({
      code: 'invalid_api_key',
    });
  });

  it('keeps the idempotency of the credential', async () => {
    const { apiKey, keyId } = await provisioned();
    app.gateway.submitReply = authorizedReply('4'.repeat(50));
    const issue = async (credential: string | null) => {
      const identity = await apiKeys.authenticate(credential ?? undefined);
      return app.issuer.issue({
        input: issuanceInput(identity.contributorIds[0]),
        idempotencyKey: 'same-key',
        identity,
      });
    };

    const first = await issue(apiKey);
    const repeated = await issue(await apiKeys.rotateIntegrationKey(keyId));

    expect(repeated.id).toBe(first.id);
    expect(app.gateway.submissions).toBe(1);
  });

  it('does not bring a revoked key back', async () => {
    const { apiKey, keyId } = await provisioned();
    await apiKeys.revokeIntegrationKey(keyId);

    await expect(apiKeys.rotateIntegrationKey(keyId)).resolves.toBeNull();
    await expect(apiKeys.authenticate(apiKey)).rejects.toMatchObject({
      code: 'invalid_api_key',
    });
  });

  it('ends revoked when both happen together', async () => {
    const { keyId } = await provisioned();

    const [rotated, revoked] = await Promise.all([
      apiKeys.rotateIntegrationKey(keyId),
      apiKeys.revokeIntegrationKey(keyId),
    ]);

    expect(revoked).toBe(true);
    if (rotated) {
      await expect(apiKeys.authenticate(rotated)).rejects.toMatchObject({
        code: 'invalid_api_key',
      });
    }
  });

  it('refuses the panel credential and unknown keys', async () => {
    await apiKeys.issuePanelKey();
    const panel = await app.connection.db.execute<{ key_id: string }>(
      sql`SELECT key_id FROM nfse_api_keys WHERE kind = 'panel'`,
    );

    await expect(
      apiKeys.rotateIntegrationKey(String(panel.rows[0]?.key_id)),
    ).resolves.toBeNull();
    await expect(
      apiKeys.rotateIntegrationKey('00000000-0000-4000-8000-000000000000'),
    ).resolves.toBeNull();
  });
});
