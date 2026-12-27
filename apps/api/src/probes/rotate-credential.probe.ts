import { AccessModule } from '../modules/access/access.module';
import { ApiKeyService } from '../modules/access/application/api-key.service';
import { DatabaseModule } from '../shared/db/database.module';

import { failCli, withCliContext } from './cli-context';

const KEY_ID_PATTERN = /^[a-f0-9-]{36}$/;

async function main(): Promise<void> {
  const keyId = process.argv[2] ?? '';
  if (!KEY_ID_PATTERN.test(keyId)) throw new Error('Provide a key ID');

  const apiKey = await withCliContext(
    [DatabaseModule, AccessModule],
    (context) => context.get(ApiKeyService).rotateIntegrationKey(keyId),
  );

  if (!apiKey) throw new Error('Integration key not found or revoked');

  process.stdout.write(
    `The previous secret no longer works.\nAPI key (shown once): ${apiKey}\n`,
  );
}

main().catch((error: unknown) => failCli('Credential rotation failed.', error));
