import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { hasErrorCode } from '../errors/error-code';

export const RESTORE_MARKER_FILE = 'restore-in-progress.json';

const FILE_MISSING = 'ENOENT';

const restoreMarkerSchema = z.strictObject({
  startedAt: z.iso.datetime(),
  safetyDump: z.string().min(1),
  safetySecrets: z.string().min(1),
});

export type RestoreMarker = z.infer<typeof restoreMarkerSchema>;

export function serializeRestoreMarker(marker: RestoreMarker): Buffer {
  return Buffer.from(JSON.stringify(marker), 'utf8');
}

export function parseRestoreMarker(content: string): RestoreMarker | null {
  try {
    const parsed = restoreMarkerSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function readRestoreMarker(
  secretsDirectory: string,
): Promise<{ present: boolean; marker: RestoreMarker | null }> {
  try {
    const content = await readFile(
      join(secretsDirectory, RESTORE_MARKER_FILE),
      'utf8',
    );
    return { present: true, marker: parseRestoreMarker(content) };
  } catch (error) {
    if (hasErrorCode(error) && error.code === FILE_MISSING) {
      return { present: false, marker: null };
    }
    throw error;
  }
}

export const RESTORE_IN_PROGRESS_MESSAGE =
  'A restore did not finish. The API will not start until it is recovered: ' +
  'run "pnpm --filter @nfse/api restore:recover" (Docker: "docker compose run --rm api node dist/cli/restore-recover.js"). ' +
  'It puts back the installation saved right before the restore; then restore the backup again.';
