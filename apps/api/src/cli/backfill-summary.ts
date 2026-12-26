import { Module } from '@nestjs/common';

import { summaryOfDpsXml } from '../modules/issuance/domain/operation-summary';
import {
  ISSUANCE_REPOSITORY,
  IssuanceRepository,
} from '../modules/issuance/domain/ports/issuance.repository';
import { DrizzleIssuanceRepository } from '../modules/issuance/infra/drizzle-issuance.repository';
import { failCli, withCliContext } from '../probes/cli-context';
import { DatabaseModule } from '../shared/db/database.module';
import { SettingsStoreModule } from '../shared/settings/store/settings-store.module';

const BATCH_SIZE = 200;

@Module({
  imports: [DatabaseModule, SettingsStoreModule],
  providers: [
    { provide: ISSUANCE_REPOSITORY, useClass: DrizzleIssuanceRepository },
  ],
})
class BackfillModule {}

async function backfill(repository: IssuanceRepository): Promise<number> {
  let afterId: string | null = null;
  let updated = 0;

  for (;;) {
    const batch = await repository.missingSummary(afterId, BATCH_SIZE);
    if (batch.length === 0) return updated;

    for (const operation of batch) {
      afterId = operation.id;
      if (!operation.signedXml) continue;
      await repository.saveSummary(
        operation.id,
        summaryOfDpsXml(operation.signedXml),
      );
      updated += 1;
    }
  }
}

async function main(): Promise<void> {
  const updated = await withCliContext([BackfillModule], (context) =>
    backfill(context.get<IssuanceRepository>(ISSUANCE_REPOSITORY)),
  );
  process.stdout.write(`Operation summaries filled: ${updated}\n`);
}

main().catch((error: unknown) => failCli('Summary backfill failed.', error));
