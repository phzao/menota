import { Global, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { APP_CONFIG, AppConfig } from '@config/app-config';

import * as schema from './schema';

const POOL_MAX_CONNECTIONS = 10;
const CONNECTION_TIMEOUT_MS = 5000;

export type Database = NodePgDatabase<typeof schema>;

export class DatabaseConnection implements OnModuleDestroy {
  readonly db: Database;
  private readonly pool: Pool;
  private readonly logger = new Logger(DatabaseConnection.name);

  constructor(url: string) {
    this.pool = new Pool({
      connectionString: url,
      max: POOL_MAX_CONNECTIONS,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    });
    this.pool.on('error', (error) => {
      this.logger.error(`Idle database client failed: ${error.message}`);
    });
    this.pool.on('connect', (client) => {
      client.on('error', (error) => {
        this.logger.error(`Database connection lost: ${error.message}`);
      });
    });
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: DatabaseConnection,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new DatabaseConnection(config.database.url),
    },
  ],
  exports: [DatabaseConnection],
})
export class DatabaseModule {}
