import { Injectable, Logger } from '@nestjs/common';

export const PROCESS_RESTARTER = 'PROCESS_RESTARTER';

export interface ProcessRestarter {
  schedule(): void;
}

const RESTART_DELAY_MS = 1500;
const FORCED_EXIT_DELAY_MS = 20_000;
const EXIT_FAILURE = 1;
const STOP_SIGNAL = 'SIGTERM';

@Injectable()
export class SignalProcessRestarter implements ProcessRestarter {
  private readonly logger = new Logger(SignalProcessRestarter.name);

  private scheduled = false;

  schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.logger.warn(
      'Stopping so the container restarts with the restored installation',
    );
    setTimeout(() => process.kill(process.pid, STOP_SIGNAL), RESTART_DELAY_MS);
    // A connection that never closes must not keep the old secrets running.
    setTimeout(() => process.exit(EXIT_FAILURE), FORCED_EXIT_DELAY_MS).unref();
  }
}
