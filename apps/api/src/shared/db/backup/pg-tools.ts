import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';

import { DomainError } from '@shared/errors/domain-error';
import {
  childProcessEnvironment,
  isMissingExecutable,
} from '@shared/tools/system-tool';

const DEFAULT_POSTGRES_PORT = '5432';
const SUCCESS_EXIT_CODE = 0;

export const PG_TOOL_FAILURE = {
  UNAVAILABLE: 'postgres_tool_unavailable',
  FAILED: 'postgres_tool_failed',
  INTERRUPTED: 'postgres_tool_interrupted',
  VERSION_MISMATCH: 'postgres_tool_version_mismatch',
} as const;

export type PgToolFailure =
  (typeof PG_TOOL_FAILURE)[keyof typeof PG_TOOL_FAILURE];

export class PgToolError extends DomainError<PgToolFailure> {
  constructor(code: PgToolFailure) {
    super(code);
  }
}

export function postgresEnvironment(databaseUrl: string): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  const sslMode = url.searchParams.get('sslmode');
  return childProcessEnvironment({
    PGHOST: url.hostname,
    PGPORT: url.port || DEFAULT_POSTGRES_PORT,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    ...(sslMode ? { PGSSLMODE: sslMode } : {}),
  });
}

export interface ToolLimits {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ToolRun {
  command: string;
  args: readonly string[];
  databaseUrl: string;
  input?: Buffer;
  limits?: ToolLimits;
}

const STOP_SIGNAL = 'SIGKILL';

function interruption(limits: ToolLimits = {}): AbortSignal {
  const { signal, timeoutMs } = limits;
  return AbortSignal.any([
    ...(signal ? [signal] : []),
    ...(timeoutMs === undefined ? [] : [AbortSignal.timeout(timeoutMs)]),
  ]);
}

function run(tool: ToolRun): { stdout: Readable; done: Promise<void> } {
  const interrupted = interruption(tool.limits);
  const child = spawn(tool.command, [...tool.args], {
    stdio: [tool.input ? 'pipe' : 'ignore', 'pipe', 'ignore'],
    env: postgresEnvironment(tool.databaseUrl),
  });
  const stop = () => child.kill(STOP_SIGNAL);
  interrupted.addEventListener('abort', stop, { once: true });
  if (interrupted.aborted) stop();
  const done = new Promise<void>((resolve, reject) => {
    child.on('error', (error) =>
      reject(
        isMissingExecutable(error)
          ? new PgToolError(PG_TOOL_FAILURE.UNAVAILABLE)
          : error,
      ),
    );
    child.on('close', (code) => {
      interrupted.removeEventListener('abort', stop);
      if (code === SUCCESS_EXIT_CODE) {
        resolve();
        return;
      }
      reject(
        new PgToolError(
          interrupted.aborted
            ? PG_TOOL_FAILURE.INTERRUPTED
            : PG_TOOL_FAILURE.FAILED,
        ),
      );
    });
  });
  if (tool.input && child.stdin) {
    child.stdin.on('error', () => undefined);
    child.stdin.end(tool.input);
  }
  if (!child.stdout) throw new PgToolError(PG_TOOL_FAILURE.FAILED);
  return { stdout: child.stdout, done };
}

export function pgDumpStream(
  databaseUrl: string,
  limits?: ToolLimits,
): {
  stdout: Readable;
  done: Promise<void>;
} {
  return run({
    command: 'pg_dump',
    args: ['--format=custom', '--no-owner', '--no-privileges'],
    databaseUrl,
    limits,
  });
}

export async function pgDump(
  databaseUrl: string,
  limits?: ToolLimits,
): Promise<Buffer> {
  const { stdout, done } = pgDumpStream(databaseUrl, limits);
  const chunks: Buffer[] = [];
  const collected = (async () => {
    for await (const chunk of stdout) chunks.push(chunk as Buffer);
  })();
  await Promise.all([collected, done]);
  return Buffer.concat(chunks);
}

export async function pgRestore(
  databaseUrl: string,
  dump: Buffer,
  limits?: ToolLimits,
): Promise<void> {
  const { stdout, done } = run({
    command: 'pg_restore',
    args: [
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      '--exit-on-error',
      `--dbname=${new URL(databaseUrl).pathname.slice(1)}`,
    ],
    databaseUrl,
    input: dump,
    limits,
  });
  stdout.resume();
  await done;
}
