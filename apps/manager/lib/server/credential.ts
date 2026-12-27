import 'server-only';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  credentialFailure,
  PANEL_FAILURE,
  type PanelFailure,
  safeErrorLabel,
} from '../api-result';

import { panelServerConfig } from './config';

const CREDENTIAL_FILE = 'credential';

export type PanelCredential =
  { ok: true; value: string } | { ok: false; error: PanelFailure };

export async function panelCredential(): Promise<PanelCredential> {
  try {
    const content = await readFile(
      join(panelServerConfig().panelDirectory, CREDENTIAL_FILE),
      'utf8',
    );
    const value = content.trim();
    return value
      ? { ok: true, value }
      : { ok: false, error: PANEL_FAILURE.CREDENTIAL_UNAVAILABLE };
  } catch (error) {
    const failure = credentialFailure(error);
    if (failure !== PANEL_FAILURE.CREDENTIAL_UNAVAILABLE) {
      console.error(`Panel credential unreadable: ${safeErrorLabel(error)}`);
    }
    return { ok: false, error: failure };
  }
}
