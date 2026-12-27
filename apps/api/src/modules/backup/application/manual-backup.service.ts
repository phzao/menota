import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, APP_MODE, AppConfig } from '@config/app-config';

import { hasPermission, PERMISSION } from '@shared/access/permissions';
import {
  ARCHIVE_ERROR,
  ARCHIVE_FORMAT_VERSION,
  ArchiveError,
  MIN_BACKUP_PASSWORD_LENGTH,
  packArchive,
  sealArchive,
} from '@shared/backup/manual-archive';
import { CertificateError } from '@shared/certificate/certificate.port';
import { StoredCertificateCheck } from '@shared/certificate/stored-certificate-check';
import { hasErrorCode } from '@shared/errors/error-code';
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
  RESTORE_REPOSITORY,
  RestoreRepository,
} from '@shared/settings/store/restore.repository';
import { LockHold } from '@shared/settings/store/session-lock';
import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
  StoredCertificate,
} from '@shared/settings/store/settings.repository';
import { SettingsLock } from '@shared/settings/store/settings-lock';

import { KeyIdentity } from '@modules/access/domain/access.types';

import {
  BACKUP_FILE,
  ExportedBackup,
  MANUAL_BACKUP_ERROR,
  ManualBackupError,
} from '../domain/backup.types';
import { backupFileName } from '../domain/backup-rules';
import { DATABASE_TOOLS, DatabaseTools } from '../domain/ports/database-tools';

const COLLECT_ATTEMPTS = 2;

interface BackupContents {
  database: Buffer;
  secrets: Buffer;
  certificate: Buffer | null;
  migrations: number;
}

export function assertBackupAccess(
  config: AppConfig,
  identity: KeyIdentity,
): void {
  if (config.mode !== APP_MODE.LOCAL) {
    throw new ManualBackupError(MANUAL_BACKUP_ERROR.MANAGED_BY_ENVIRONMENT);
  }
  if (!hasPermission(identity, PERMISSION.BACKUP_RESTORE)) {
    throw new ManualBackupError(MANUAL_BACKUP_ERROR.NOT_AUTHORIZED);
  }
}

@Injectable()
export class ManualBackupService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(RESTORE_REPOSITORY) private readonly restores: RestoreRepository,
    @Inject(DATABASE_TOOLS) private readonly tools: DatabaseTools,
    @Inject(SECRET_FILE_STORE) private readonly files: SecretFileStore,
    private readonly certificates: StoredCertificateCheck,
    private readonly lock: SettingsLock,
  ) {}

  async export(
    identity: KeyIdentity,
    password: string,
  ): Promise<ExportedBackup> {
    assertBackupAccess(this.config, identity);
    if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
      throw new ArchiveError(ARCHIVE_ERROR.WEAK_PASSWORD);
    }

    const createdAt = new Date();
    await this.tools.assertCompatible();
    const contents = await this.lock.run((hold) => this.collect(hold));
    const plain = packArchive(
      {
        formatVersion: ARCHIVE_FORMAT_VERSION,
        createdAt: createdAt.toISOString(),
        appliedMigrations: contents.migrations,
      },
      [
        { name: BACKUP_FILE.DATABASE, data: contents.database },
        { name: BACKUP_FILE.SECRETS, data: contents.secrets },
        ...(contents.certificate
          ? [{ name: BACKUP_FILE.CERTIFICATE, data: contents.certificate }]
          : []),
      ],
    );

    const data = await sealArchive(plain, password);
    await this.settings.recordManualBackup(createdAt);
    return { fileName: backupFileName(createdAt), data };
  }

  private async collect(
    hold: LockHold,
    attemptsLeft: number = COLLECT_ATTEMPTS,
  ): Promise<BackupContents> {
    const secrets = await this.files.read(LOCAL_SECRETS_FILE);
    const parsedSecrets = secrets
      ? parseLocalSecrets(secrets.toString('utf8'))
      : null;
    if (!secrets || !parsedSecrets) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.EXPORT_INCOMPLETE);
    }

    const before = await this.settings.read();
    const certificate = before.certificate
      ? await this.usableCertificate(
          before.certificate,
          encryptionKeyOf(parsedSecrets),
        )
      : null;
    const database = await this.tools.dump(hold.signal);
    const migrations = await this.restores.appliedMigrations();
    await hold.assertHeld();

    // The dump and the certificate must describe the same installation.
    const after = await this.settings.read();
    if (after.configurationRevision === before.configurationRevision) {
      return { database, secrets, certificate, migrations };
    }
    if (attemptsLeft <= 1) {
      throw new ManualBackupError(MANUAL_BACKUP_ERROR.SETTINGS_CHANGED);
    }
    return this.collect(hold, attemptsLeft - 1);
  }

  // The certificate has to open with what the package itself carries.
  private async usableCertificate(
    stored: StoredCertificate,
    encryptionKey: Buffer,
  ): Promise<Buffer> {
    try {
      const pfx = await this.files.read(stored.file);
      if (pfx && (await this.certificates.opens(stored, pfx, encryptionKey))) {
        return pfx;
      }
    } catch (error) {
      if (!(error instanceof CertificateError) && !hasErrorCode(error)) {
        throw error;
      }
    }
    throw new ManualBackupError(MANUAL_BACKUP_ERROR.CERTIFICATE_UNUSABLE);
  }
}
