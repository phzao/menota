import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import {
  openArchive,
  OpenedArchive,
  unpackArchive,
} from '@shared/backup/manual-archive';
import {
  RESTORE_MARKER_FILE,
  serializeRestoreMarker,
} from '@shared/backup/restore-marker';
import { StoredCertificateCheck } from '@shared/certificate/stored-certificate-check';
import {
  PROCESS_RESTARTER,
  ProcessRestarter,
} from '@shared/runtime/process-restarter';
import {
  encryptionKeyOf,
  LOCAL_SECRETS_FILE,
  parseLocalSecrets,
} from '@shared/secrets/local-secrets';
import {
  SECRET_FILE_STORE,
  SecretFileStore,
} from '@shared/secrets/secret-file.store';
import {
  RESET_OUTCOME,
  ResetOutcome,
  RESTORE_REPOSITORY,
  RestoreRepository,
} from '@shared/settings/store/restore.repository';
import { RestoreGate } from '@shared/settings/store/restore-gate';
import { combinedHold, LockHold } from '@shared/settings/store/session-lock';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
} from '@shared/settings/store/settings.repository';
import { SettingsLock } from '@shared/settings/store/settings-lock';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  BACKUP_FILE,
  MANUAL_BACKUP_ERROR,
  ManualBackupError,
  ManualBackupErrorCode,
  RestoreSummary,
} from '../domain/backup.types';
import {
  previousSecretsFile,
  restoredMigrationsSupported,
  restoreTargetProblem,
} from '../domain/backup-rules';
import { DATABASE_TOOLS, DatabaseTools } from '../domain/ports/database-tools';

import { assertBackupAccess } from './manual-backup.service';

const REFUSED_RESET: Record<
  Exclude<ResetOutcome, typeof RESET_OUTCOME.RESET>,
  ManualBackupErrorCode
> = {
  blocked_by_dependents: MANUAL_BACKUP_ERROR.FOREIGN_TABLES,
  in_use: MANUAL_BACKUP_ERROR.INSTALLATION_NOT_EMPTY,
  busy: MANUAL_BACKUP_ERROR.DATABASE_BUSY,
};

// While the cleanup runs its result is unknown, so it counts as touched.
interface RestoreProgress {
  databaseTouched: boolean;
  // The next start will refuse to run and ask for restore:recover.
  recoveryRequired: boolean;
}

interface ValidatedBackup {
  createdAt: Date;
  database: Buffer;
  secrets: Buffer;
  encryptionKey: Buffer;
  certificate: Buffer | null;
}

function validated(
  archive: OpenedArchive,
  knownMigrations: number,
): ValidatedBackup {
  const database = archive.files.get(BACKUP_FILE.DATABASE);
  const secrets = archive.files.get(BACKUP_FILE.SECRETS);
  const parsedSecrets = secrets
    ? parseLocalSecrets(secrets.toString('utf8'))
    : null;
  const createdAt = new Date(archive.meta.createdAt);
  if (
    !database ||
    !secrets ||
    !parsedSecrets ||
    Number.isNaN(createdAt.getTime())
  ) {
    throw new ManualBackupError(MANUAL_BACKUP_ERROR.BACKUP_INCOMPLETE);
  }
  if (
    !restoredMigrationsSupported(
      archive.meta.appliedMigrations,
      knownMigrations,
    )
  ) {
    throw new ManualBackupError(MANUAL_BACKUP_ERROR.BACKUP_TOO_NEW);
  }
  return {
    createdAt,
    database,
    secrets,
    encryptionKey: encryptionKeyOf(parsedSecrets),
    certificate: archive.files.get(BACKUP_FILE.CERTIFICATE) ?? null,
  };
}

@Injectable()
export class RestoreService {
  private readonly logger = new Logger(RestoreService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DATABASE_TOOLS) private readonly tools: DatabaseTools,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(RESTORE_REPOSITORY) private readonly restores: RestoreRepository,
    @Inject(SECRET_FILE_STORE) private readonly files: SecretFileStore,
    @Inject(PROCESS_RESTARTER) private readonly restarter: ProcessRestarter,
    private readonly certificates: StoredCertificateCheck,
    private readonly gate: RestoreGate,
    private readonly lock: SettingsLock,
  ) {}

  async restore(
    identity: KeyIdentity,
    sealed: Buffer,
    password: string,
  ): Promise<RestoreSummary> {
    assertBackupAccess(this.config, identity);
    const backup = validated(
      unpackArchive(await openArchive(sealed, password)),
      this.tools.knownMigrations(),
    );

    // Closed before the first check, so no document appears in between.
    const gateHold = await this.gate.close();
    const progress: RestoreProgress = {
      databaseTouched: false,
      recoveryRequired: false,
    };
    try {
      return await this.lock.runDuringRestore((settingsHold) =>
        this.restoreLocked(
          backup,
          combinedHold(gateHold, settingsHold),
          progress,
        ),
      );
    } catch (error) {
      if (!progress.recoveryRequired) {
        await this.gate.reopen();
        throw error;
      }
      // Whatever the cause, the operator now has to recover the installation.
      const cause = error instanceof Error ? error.name : typeof error;
      this.logger.error(`Restore failed: ${cause}`);
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.RESTORE_FAILED);
    }
  }

  private async restoreLocked(
    backup: ValidatedBackup,
    hold: LockHold,
    progress: RestoreProgress,
  ): Promise<RestoreSummary> {
    const [usage, otherTables] = await Promise.all([
      this.restores.installationUsage(),
      this.restores.foreignRelations(),
    ]);
    const problem = restoreTargetProblem(usage, otherTables);
    if (problem) throw new ManualBackupError(problem);
    await this.tools.assertCompatible();

    try {
      await this.safetyBackup(hold);
      const summary = await this.replaceInstallation(backup, hold, progress);
      await this.files.remove(RESTORE_MARKER_FILE);
      this.restarter.schedule();
      return summary;
    } catch (error) {
      await this.afterFailure(progress);
      throw error;
    }
  }

  private async afterFailure(progress: RestoreProgress): Promise<void> {
    // With the marker left behind, a later recovery would put back the safety
    // copy and drop every document created after it.
    progress.recoveryRequired =
      progress.databaseTouched || !(await this.removeMarker());
    if (!progress.recoveryRequired) return;

    this.logger.error('Restore interrupted; stopping until it is recovered');
    this.restarter.schedule();
  }

  private async removeMarker(): Promise<boolean> {
    try {
      await this.files.remove(RESTORE_MARKER_FILE);
      return true;
    } catch {
      this.logger.error('The restore marker could not be removed');
      return false;
    }
  }

  private async safetyBackup(hold: LockHold): Promise<void> {
    const currentSecrets = await this.files.read(LOCAL_SECRETS_FILE);
    if (!currentSecrets) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.SAFETY_BACKUP_FAILED);
    }

    const safetyDump = await this.tools.saveSafetyCopy(hold.signal);
    const safetySecrets = previousSecretsFile(safetyDump);
    await this.files.write(safetySecrets, currentSecrets);
    await this.files.write(
      RESTORE_MARKER_FILE,
      serializeRestoreMarker({
        startedAt: new Date().toISOString(),
        safetyDump,
        safetySecrets,
      }),
    );
  }

  private async replaceInstallation(
    backup: ValidatedBackup,
    hold: LockHold,
    progress: RestoreProgress,
  ): Promise<RestoreSummary> {
    await hold.assertHeld();
    progress.databaseTouched = true;
    let reset: ResetOutcome;
    try {
      reset = await this.restores.resetDatabase({ requireEmpty: true });
    } catch {
      this.logger.error(
        'Restore interrupted while clearing the database; its state is unknown',
      );
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.RESTORE_FAILED);
    }
    if (reset !== RESET_OUTCOME.RESET) {
      progress.databaseTouched = false;
      this.logger.error(`Restore refused (${reset}); nothing changed`);
      throw new ManualBackupError(REFUSED_RESET[reset]);
    }

    await this.tools.load(backup.database, hold.signal);
    await hold.assertHeld();
    await this.tools.migrate();

    await hold.assertHeld();
    const certificateMissing = !(await this.restoreCertificate(backup));
    const normalized = await this.restores.normalizeUnfinished();
    await this.restores.resetSettingsAfterRestore();
    await this.restores.record(backup.createdAt);
    await hold.assertHeld();
    await this.files.write(LOCAL_SECRETS_FILE, backup.secrets);

    return {
      backupCreatedAt: backup.createdAt.toISOString(),
      normalizedOperations: normalized.operations,
      normalizedEvents: normalized.events,
      certificateMissing,
      restartScheduled: true,
    };
  }

  // Older packages may lack the certificate or carry one that does not open.
  // The restored installation then asks for a new upload.
  private async restoreCertificate(backup: ValidatedBackup): Promise<boolean> {
    const stored = (await this.settings.read()).certificate;
    if (!stored) return true;

    const { certificate, encryptionKey } = backup;
    if (
      certificate &&
      (await this.certificates.opens(stored, certificate, encryptionKey))
    ) {
      await this.files.write(stored.file, certificate);
      return true;
    }

    this.logger.warn('The backup has no usable certificate; upload it again');
    await this.settings.clearCertificate();
    return false;
  }
}
