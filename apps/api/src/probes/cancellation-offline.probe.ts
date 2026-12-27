import { Module } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '../config/app-config';
import { DpsModule } from '../modules/dps/dps.module';
import { CancellationEventPreparer } from '../modules/events/infra/cancellation-event.preparer';
import { NFSE_ACCESS_KEY_PATTERN } from '../shared/fiscal/fiscal-codes';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '../shared/settings/nfse-settings.port';
import { SettingsModule } from '../shared/settings/settings.module';

import { failCli, withCliContext } from './cli-context';

@Module({
  imports: [SettingsModule, DpsModule],
  providers: [CancellationEventPreparer],
})
class OfflineCancellationModule {}

async function main(): Promise<void> {
  const accessKey = process.argv[2] ?? '';
  if (!NFSE_ACCESS_KEY_PATTERN.test(accessKey)) {
    process.stderr.write('Invalid access key.\n');
    process.exitCode = 1;
    return;
  }

  await withCliContext([OfflineCancellationModule], async (context) => {
    const { nfse } = context.get<AppConfig>(APP_CONFIG);
    if (!nfse.issuer || nfse.productionIssuanceEnabled) {
      process.stderr.write(
        'Configure the issuer and disable production issuance.\n',
      );
      process.exitCode = 1;
      return;
    }

    const snapshot = await context
      .get<NfseSettingsProvider>(NFSE_SETTINGS)
      .snapshot();
    await context.get(CancellationEventPreparer).prepare(
      {
        accessKey,
        author: nfse.issuer.document,
        reason: { reasonCode: '9', reason: 'Validacao local sem transmissao' },
      },
      snapshot,
    );
    process.stdout.write(
      'OK: cancellation XML and signature validated offline.\n',
    );
  });
}

main().catch((error: unknown) =>
  failCli('Offline cancellation failed.', error),
);
