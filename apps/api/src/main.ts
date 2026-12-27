import 'reflect-metadata';

import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { Logger as NestLogger, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { loadRuntimeConfig } from './config/runtime-config';
import {
  readRestoreMarker,
  RESTORE_IN_PROGRESS_MESSAGE,
} from './shared/backup/restore-marker';
import {
  BACKUP_OUTCOME,
  backupBeforeMigrations,
  BackupError,
} from './shared/db/backup/pre-migration-backup';
import {
  BASELINE_REQUIRED_MESSAGE,
  MIGRATION_OUTCOME,
} from './shared/db/migration-state';
import { applyMigrations } from './shared/db/migrations';
import { registerBackupUpload } from './shared/http/backup-upload';
import { GlobalExceptionFilter } from './shared/http/global-exception.filter';
import { setupSwagger } from './shared/swagger/swagger';

const EXIT_FAILURE = 1;

async function bootstrap(): Promise<void> {
  const config = await loadRuntimeConfig(process.env);
  const startup = new NestLogger('Startup');
  if (
    config.local &&
    (await readRestoreMarker(config.local.secretsDirectory)).present
  ) {
    startup.error(RESTORE_IN_PROGRESS_MESSAGE);
    process.exitCode = EXIT_FAILURE;
    return;
  }
  if (config.local) {
    try {
      const backup = await backupBeforeMigrations(
        config.database.url,
        config.local,
      );
      if (backup === BACKUP_OUTCOME.CREATED) {
        startup.log('Encrypted backup created before applying migrations');
      }
    } catch (error) {
      if (!(error instanceof BackupError)) throw error;
      startup.error(
        `Backup before migrations failed (${error.code}); migrations were not applied`,
      );
      process.exitCode = EXIT_FAILURE;
      return;
    }
  }

  const migration = await applyMigrations(config.database.url);
  if (migration === MIGRATION_OUTCOME.BASELINE_REQUIRED) {
    startup.error(BASELINE_REQUIRED_MESSAGE);
    process.exitCode = EXIT_FAILURE;
    return;
  }

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(config),
    new FastifyAdapter({
      bodyLimit: config.http.bodyLimitBytes,
      trustProxy: false,
    }),
    { bufferLogs: true },
  );

  registerBackupUpload(app.getHttpAdapter().getInstance());
  app.useLogger(app.get(Logger));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  await app.register(cors, {
    origin: config.http.corsOrigins,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  });
  await app.register(helmet);

  setupSwagger(app, config.http);
  app.enableShutdownHooks();

  await app.listen(config.http.port, config.http.host);
}

void bootstrap();
