import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';

import { isNativeError } from '../errors/native-error';

import { crlDistributionUrls, parseCrl } from './crl';
import { CRL_FETCHER, CrlFetcher } from './crl-fetcher';
import { DerError } from './der-reader';
import {
  assessRevocation,
  EMPTY_REVOCATION_STATE,
  nextRefreshDelay,
  REVOCATION_FAILURE,
  RevocationAssessment,
  RevocationFailure,
  RevocationRecord,
  revocationRecord,
  RevocationState,
  RevocationTarget,
} from './revocation';
import {
  REVOCATION_STATE_STORE,
  RevocationStateStore,
} from './revocation-state.store';

export const REVOCATION_MONITOR = 'REVOCATION_MONITOR';

export interface RevocationMonitor {
  track(target: RevocationTarget): void;
  assessment(digest: string): RevocationAssessment;
  refreshNow(): Promise<RevocationAssessment | null>;
}

type ListOutcome = RevocationRecord | RevocationFailure;

@Injectable()
export class CrlRevocationMonitor
  implements RevocationMonitor, OnModuleDestroy
{
  private readonly logger = new Logger(CrlRevocationMonitor.name);
  private target: RevocationTarget | null = null;
  private state: RevocationState = EMPTY_REVOCATION_STATE;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    @Inject(CRL_FETCHER) private readonly fetcher: CrlFetcher,
    @Inject(REVOCATION_STATE_STORE)
    private readonly store: RevocationStateStore,
  ) {}

  onModuleDestroy(): void {
    this.clearTimer();
  }

  track(target: RevocationTarget): void {
    if (this.target?.digest === target.digest) return;
    this.target = target;
    void this.restoreThenRefresh(target.digest);
  }

  assessment(digest: string): RevocationAssessment {
    return assessRevocation(this.state, digest, new Date());
  }

  async refreshNow(): Promise<RevocationAssessment | null> {
    await this.refresh();
    return this.target ? this.assessment(this.target.digest) : null;
  }

  private async restoreThenRefresh(digest: string): Promise<void> {
    try {
      const stored = await this.store.load();
      if (this.target?.digest === digest && stored.record?.digest === digest) {
        this.state = stored;
      }
    } catch (error) {
      const name = isNativeError(error) ? error.name : typeof error;
      this.logger.warn(`Stored revocation state ignored: ${name}`);
    }
    await this.refresh();
  }

  private refresh(): Promise<void> {
    const run = (this.running ?? Promise.resolve())
      .then(() => this.check())
      .catch((error: unknown) => {
        const name = isNativeError(error) ? error.name : typeof error;
        this.logger.error(`Certificate revocation check crashed: ${name}`);
      });
    const tracked: Promise<void> = run.finally(() => {
      if (this.running === tracked) this.running = null;
    });
    this.running = tracked;
    return tracked;
  }

  private async check(): Promise<void> {
    const target = this.target;
    if (!target) return;

    this.clearTimer();
    const outcome = await this.checkLists(target);
    const at = new Date();
    if (this.target?.digest !== target.digest) return;

    this.state =
      typeof outcome === 'string'
        ? { ...this.state, lastAttemptAt: at, lastFailure: outcome }
        : { record: outcome, lastAttemptAt: at, lastFailure: null };
    if (typeof outcome === 'string') {
      this.logger.warn(`Certificate revocation check failed: ${outcome}`);
    }
    await this.store.save(this.state);
    this.schedule(target.digest, at);
  }

  private async checkLists(target: RevocationTarget): Promise<ListOutcome> {
    const urls = crlDistributionUrls(target.certificate);
    if (urls.length === 0) return REVOCATION_FAILURE.NO_DISTRIBUTION_POINT;

    let failure: RevocationFailure = REVOCATION_FAILURE.UNAVAILABLE;
    for (const url of urls) {
      const outcome = await this.checkList(url, target);
      if (typeof outcome !== 'string') return outcome;
      failure = outcome;
    }
    return failure;
  }

  private async checkList(
    url: string,
    target: RevocationTarget,
  ): Promise<ListOutcome> {
    let bytes: Buffer;
    try {
      bytes = await this.fetcher.fetch(url);
    } catch (error) {
      if (isNativeError(error)) return REVOCATION_FAILURE.UNAVAILABLE;
      throw error;
    }

    try {
      return (
        revocationRecord(parseCrl(bytes), target, new Date()) ??
        REVOCATION_FAILURE.INVALID_LIST
      );
    } catch (error) {
      if (error instanceof DerError || isNativeError(error)) {
        return REVOCATION_FAILURE.INVALID_LIST;
      }
      throw error;
    }
  }

  private schedule(digest: string, at: Date): void {
    const delay = nextRefreshDelay(this.state, digest, at);
    this.timer = setTimeout(() => void this.refresh(), delay);
    this.timer.unref();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
