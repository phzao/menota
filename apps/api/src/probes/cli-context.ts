import 'reflect-metadata';

import {
  DynamicModule,
  INestApplicationContext,
  Module,
  Type,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppConfig } from '../config/app-config';
import { ConfigModule } from '../config/config.module';
import { loadRuntimeConfig } from '../config/runtime-config';

@Module({})
class CliModule {
  static register(
    config: AppConfig,
    imports: Array<Type | DynamicModule>,
  ): DynamicModule {
    return {
      module: CliModule,
      imports: [ConfigModule.forRoot(config), ...imports],
    };
  }
}

export async function withCliContext<T>(
  imports: Array<Type | DynamicModule>,
  run: (context: INestApplicationContext) => Promise<T>,
): Promise<T> {
  const context = await NestFactory.createApplicationContext(
    CliModule.register(await loadRuntimeConfig(process.env), imports),
    { logger: false },
  );

  try {
    return await run(context);
  } finally {
    await context.close();
  }
}

export function failCli(message: string, error: unknown): void {
  const reason =
    error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError';

  process.stderr.write(`${message} (${reason})\n`);
  process.exitCode = 1;
}
