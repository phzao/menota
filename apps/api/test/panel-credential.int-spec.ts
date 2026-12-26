import { sql } from 'drizzle-orm';

import type { AppConfig } from '../src/config/app-config';
import { APP_CONFIG } from '../src/config/app-config';
import { ApiKeyService } from '../src/modules/access/application/api-key.service';
import { PanelCredentialService } from '../src/modules/access/application/panel-credential.service';
import type { PanelCredentialStore } from '../src/modules/access/domain/ports/panel-credential.store';
import { ALL_PERMISSIONS } from '../src/shared/access/permissions';

import type { IssuanceTestApp } from './support/issuance-test-app';
import {
  createIssuanceTestApp,
  provisionIdentity,
  resetDatabase,
} from './support/issuance-test-app';

class MemoryStore implements PanelCredentialStore {
  value: string | null = null;

  async read(): Promise<string | null> {
    return this.value;
  }

  async write(apiKey: string): Promise<void> {
    this.value = apiKey;
  }
}

let app: IssuanceTestApp;
let apiKeys: ApiKeyService;
let store: MemoryStore;
let panel: PanelCredentialService;

beforeAll(async () => {
  app = await createIssuanceTestApp();
  apiKeys = app.module.get(ApiKeyService);
});

afterAll(async () => {
  await app?.module.close();
});

beforeEach(async () => {
  await resetDatabase(app.connection);
  store = new MemoryStore();
  panel = new PanelCredentialService(
    app.module.get<AppConfig>(APP_CONFIG),
    store,
    apiKeys,
  );
});

async function panelRows(): Promise<number> {
  const result = await app.connection.db.execute(
    sql`SELECT id FROM nfse_api_keys WHERE kind = 'panel'`,
  );
  return result.rows.length;
}

describe('Panel credential', () => {
  it('is created once with every permission and the configured issuer', async () => {
    const integration = await provisionIdentity(app);
    await panel.ensure();
    const first = store.value;
    await panel.ensure();

    const identity = await apiKeys.authenticate(store.value ?? undefined);
    expect(store.value).toBe(first);
    expect(identity.permissions).toEqual(ALL_PERMISSIONS);
    expect(identity.contributorIds).toEqual(integration.contributorIds);
    expect(await panelRows()).toBe(1);
  });

  it('rotates the secret, keeps the id and refuses the old key at once', async () => {
    await panel.ensure();
    const previous = store.value ?? undefined;
    const before = await apiKeys.authenticate(previous);

    await panel.rotate();

    const after = await apiKeys.authenticate(store.value ?? undefined);
    expect(after.id).toBe(before.id);
    await expect(apiKeys.authenticate(previous)).rejects.toMatchObject({
      code: 'invalid_api_key',
    });
    expect(await panelRows()).toBe(1);
  });

  it('replaces a credential file that no longer authenticates', async () => {
    await panel.ensure();
    const id = (await apiKeys.authenticate(store.value ?? undefined)).id;
    store.value = 'nfse_invalid';

    await panel.ensure();

    expect((await apiKeys.authenticate(store.value ?? undefined)).id).toBe(id);
  });

  it('does not accept an integration key as the panel credential', async () => {
    const integration = await apiKeys.provision({
      document: '12345678000195',
      profile: 'integration',
    });
    store.value = integration.apiKey;

    await panel.ensure();

    expect(store.value).not.toBe(integration.apiKey);
    expect(await panelRows()).toBe(1);
  });
});
