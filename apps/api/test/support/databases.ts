import { randomUUID } from 'node:crypto';

import { Client } from 'pg';

import { databaseUrlWithName } from '@shared/db/baseline';

const TEST_DATABASE_PREFIX = 'menota_test_';

export interface ThrowawayDatabase {
  url: string;
  drop(): Promise<void>;
}

function serverUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set by the global setup');
  return url;
}

export async function withClient<T>(
  url: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export async function clearApiKeys(): Promise<void> {
  await withClient(serverUrl(), (client) =>
    client.query('TRUNCATE nfse_api_keys'),
  );
}

export async function createThrowawayDatabase(): Promise<ThrowawayDatabase> {
  const name = `${TEST_DATABASE_PREFIX}${randomUUID().replaceAll('-', '')}`;
  await withClient(serverUrl(), (client) =>
    client.query(`CREATE DATABASE "${name}"`),
  );

  return {
    url: databaseUrlWithName(serverUrl(), name),
    drop: async () => {
      await withClient(serverUrl(), (client) =>
        client.query(`DROP DATABASE IF EXISTS "${name}"`),
      );
    },
  };
}
