import type { Provider, Type } from '@nestjs/common';

import type { AppConfig } from '@config/app-config';
import { APP_CONFIG, APP_MODE } from '@config/app-config';

export function providerByMode<T>(
  token: string,
  server: Type<T>,
  local: Type<T>,
): Provider[] {
  return [
    server,
    local,
    {
      provide: token,
      useFactory: (config: AppConfig, serverImpl: T, localImpl: T): T =>
        config.mode === APP_MODE.LOCAL ? localImpl : serverImpl,
      inject: [APP_CONFIG, server, local],
    },
  ];
}
