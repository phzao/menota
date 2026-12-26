import { Module } from '@nestjs/common';

import { CLOCK_MONITOR, MemoryClockMonitor } from './clock';
import { HttpsMtlsClient } from './https-mtls.client';
import { MTLS_CLIENT } from './mtls-client.port';

@Module({
  providers: [
    { provide: CLOCK_MONITOR, useClass: MemoryClockMonitor },
    { provide: MTLS_CLIENT, useClass: HttpsMtlsClient },
  ],
  exports: [MTLS_CLIENT, CLOCK_MONITOR],
})
export class SefinModule {}
