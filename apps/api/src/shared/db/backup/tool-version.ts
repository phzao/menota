import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { sql } from 'drizzle-orm';

import {
  childProcessEnvironment,
  isMissingExecutable,
} from '@shared/tools/system-tool';

import type { Database } from '../database.module';

import { PG_TOOL_FAILURE, PgToolError } from './pg-tools';

const run = promisify(execFile);

const TOOLS = ['pg_dump', 'pg_restore'] as const;
const TOOL_VERSION = /\(PostgreSQL\) (\d+)/;
const VERSION_TIMEOUT_MS = 10_000;
const VERSIONS_PER_MAJOR = 10_000;

export function toolMajorVersion(output: string): number | null {
  const major = TOOL_VERSION.exec(output)?.[1];
  return major ? Number(major) : null;
}

async function installedMajorVersion(tool: string): Promise<number | null> {
  try {
    const { stdout } = await run(tool, ['--version'], {
      env: childProcessEnvironment(),
      timeout: VERSION_TIMEOUT_MS,
    });
    return toolMajorVersion(stdout);
  } catch (error) {
    throw new PgToolError(
      isMissingExecutable(error)
        ? PG_TOOL_FAILURE.UNAVAILABLE
        : PG_TOOL_FAILURE.FAILED,
    );
  }
}

async function serverMajorVersion(
  db: Pick<Database, 'execute'>,
): Promise<number> {
  const result = await db.execute<{ version: number }>(
    sql`SELECT current_setting('server_version_num')::int AS version`,
  );
  return Math.floor((result.rows[0]?.version ?? 0) / VERSIONS_PER_MAJOR);
}

// A newer pg_restore sends settings that an older server refuses, and a newer
// pg_dump writes files that an older pg_restore cannot read.
export async function assertToolsMatchServer(
  db: Pick<Database, 'execute'>,
): Promise<void> {
  const server = await serverMajorVersion(db);
  for (const tool of TOOLS) {
    if ((await installedMajorVersion(tool)) !== server) {
      throw new PgToolError(PG_TOOL_FAILURE.VERSION_MISMATCH);
    }
  }
}
