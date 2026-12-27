import { AccessModule } from '../modules/access/access.module';
import { ApiKeyService } from '../modules/access/application/api-key.service';
import { DatabaseModule } from '../shared/db/database.module';

import { failCli, withCliContext } from './cli-context';

const KEY_ID_PATTERN = /^[a-f0-9-]{36}$/;

async function main(): Promise<void> {
  const keyId = process.argv[2] ?? '';
  if (!KEY_ID_PATTERN.test(keyId)) throw new Error('Provide a key ID');

  const revoked = await withCliContext(
    [DatabaseModule, AccessModule],
    (context) => context.get(ApiKeyService).revoke(keyId),
  );

  if (!revoked) throw new Error('Key not found or already revoked');

  process.stdout.write('Credential revoked\n');
}

main().catch((error: unknown) =>
  failCli('Credential revocation failed.', error),
);
