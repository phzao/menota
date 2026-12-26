import { ConfigurationError } from '../config/configuration.error';
import { AccessModule } from '../modules/access/access.module';
import type { CredentialProfile } from '../modules/access/application/api-key.service';
import {
  ApiKeyService,
  CREDENTIAL_PROFILE,
} from '../modules/access/application/api-key.service';
import { DatabaseModule } from '../shared/db/database.module';

import { failCli, withCliContext } from './cli-context';

const PROFILE_FLAGS: ReadonlyMap<string, CredentialProfile> = new Map([
  ['--operator', CREDENTIAL_PROFILE.OPERATOR],
  ['--admin', CREDENTIAL_PROFILE.ADMIN],
]);

async function main(): Promise<void> {
  const document = process.argv[2] ?? '';
  const flag = process.argv[3];
  const profile = flag
    ? PROFILE_FLAGS.get(flag)
    : CREDENTIAL_PROFILE.INTEGRATION;
  if (!profile) {
    throw new ConfigurationError('Unknown flag; use --operator or --admin');
  }

  const credential = await withCliContext(
    [DatabaseModule, AccessModule],
    (context) => context.get(ApiKeyService).provision({ document, profile }),
  );

  process.stdout.write(
    `Contributor ID: ${credential.contributorId}\nProfile: ${profile}\nAPI key (shown once): ${credential.apiKey}\n`,
  );
}

main().catch((error: unknown) =>
  failCli(
    'Credential creation failed. Pass a valid CPF or CNPJ and optionally --operator or --admin.',
    error,
  ),
);
