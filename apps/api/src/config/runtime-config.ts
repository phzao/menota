import { ensureLocalSecrets } from '../shared/secrets/local-secrets-store';

import type { AppConfig } from './app-config';
import { APP_MODE } from './app-config';
import {
  loadAppConfig,
  LOCAL_DEFAULT_DIRECTORIES,
  readAppMode,
} from './env.validation';

export async function loadRuntimeConfig(
  source: NodeJS.ProcessEnv,
): Promise<AppConfig> {
  if (readAppMode(source) !== APP_MODE.LOCAL) return loadAppConfig(source);

  const directory =
    source.ME_NOTA_SECRETS_DIR?.trim() || LOCAL_DEFAULT_DIRECTORIES.SECRETS;
  return loadAppConfig(source, await ensureLocalSecrets(directory));
}
