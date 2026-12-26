import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { DpsPreparer } from '../modules/dps/domain/ports/dps-preparer';
import { DPS_PREPARER } from '../modules/dps/domain/ports/dps-preparer';
import { DpsModule } from '../modules/dps/dps.module';
import type { NfseSettingsProvider } from '../shared/settings/nfse-settings.port';
import { NFSE_SETTINGS } from '../shared/settings/nfse-settings.port';
import { SettingsModule } from '../shared/settings/settings.module';

import { failCli, withCliContext } from './cli-context';

const OWNER_ONLY_PERMISSIONS = 0o600;

async function main(): Promise<void> {
  const [inputPath, schemaPath, outputPath] = process.argv.slice(2);

  if (!inputPath || !schemaPath || !outputPath) {
    process.stderr.write(
      'Usage: pnpm --filter @nfse/api probe:dps -- <input.json> <official-schema.xsd> <output.xml>\n',
    );
    process.exitCode = 1;
    return;
  }

  const input: unknown = JSON.parse(await readFile(resolve(inputPath), 'utf8'));

  const result = await withCliContext(
    [DpsModule, SettingsModule],
    async (context) => {
      const settings = context.get<NfseSettingsProvider>(NFSE_SETTINGS);
      const snapshot = {
        ...(await settings.configuration()),
        dpsSchemaPath: resolve(schemaPath),
        certificate: await settings.credential(),
        issuer: null,
      };
      return context.get<DpsPreparer>(DPS_PREPARER).prepare(input, snapshot);
    },
  );

  await writeFile(resolve(outputPath), result.signedXml, {
    flag: 'wx',
    mode: OWNER_ONLY_PERMISSIONS,
  });

  process.stdout.write(`DPS ${result.id} saved. SHA-256: ${result.sha256}\n`);
}

main().catch((error: unknown) =>
  failCli(
    'DPS preparation failed. Check offline input, official XSD, certificate and signature settings.',
    error,
  ),
);
