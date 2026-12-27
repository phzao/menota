import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, APP_MODE, AppConfig } from '@config/app-config';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import {
  RESTORE_REPOSITORY,
  RestoreRepository,
} from '@shared/settings/store/restore.repository';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
} from '@shared/settings/store/settings.repository';
import { SettingsLock } from '@shared/settings/store/settings-lock';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  MANUAL_BACKUP_ERROR,
  ManualBackupError,
  NumberingRequest,
} from '../domain/backup.types';
import { numberingProblem, targetSeries } from '../domain/backup-rules';

@Injectable()
export class NumberingService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(RESTORE_REPOSITORY) private readonly restores: RestoreRepository,
    private readonly lock: SettingsLock,
  ) {}

  async decide(
    identity: KeyIdentity,
    request: NumberingRequest,
  ): Promise<void> {
    if (this.config.mode !== APP_MODE.LOCAL) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.MANAGED_BY_ENVIRONMENT);
    }
    if (!hasPermission(identity, PERMISSION.ENABLE_PRODUCTION)) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.NOT_AUTHORIZED);
    }

    await this.lock.run(async (hold) => {
      const { dpsSeries } = await this.settings.read();
      const series = targetSeries(request, dpsSeries);
      const [requestedSeriesUsed, blockingInCurrentSeries] = await Promise.all([
        series === dpsSeries
          ? Promise.resolve(true)
          : this.restores.seriesUsed(series),
        this.restores.blockingInSeries(dpsSeries),
      ]);
      const problem = numberingProblem(request, {
        currentSeries: dpsSeries,
        requestedSeriesUsed,
        blockingInCurrentSeries,
      });
      if (problem) throw new ManualBackupError(problem);

      await hold.assertHeld();
      if (series !== dpsSeries) await this.settings.saveDpsSeries(series);
      const restore = await this.restores.latest();
      if (restore && restore.numberingDecision === null) {
        await this.restores.recordDecision({
          restoreId: restore.id,
          decision: request.decision,
          series,
          decidedBy: identity.id,
          decidedAt: new Date(),
        });
      }
    });
  }
}
