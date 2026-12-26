import { Injectable } from '@nestjs/common';

export const CLOCK_POLICY = {
  WARNING_MS: 30_000,
  BLOCK_MS: 120_000,
  MAX_ROUND_TRIP_MS: 5_000,
  CONSECUTIVE_TO_BLOCK: 2,
} as const;

export const CLOCK_STATUS = {
  UNKNOWN: 'unknown',
  OK: 'ok',
  WARNING: 'warning',
  BLOCKED: 'blocked',
} as const;

export type ClockStatus = (typeof CLOCK_STATUS)[keyof typeof CLOCK_STATUS];

export interface ClockSample {
  skewMs: number;
  measuredAt: Date;
}

export interface ClockAssessment {
  status: ClockStatus;
  skewSeconds: number | null;
  measuredAt: string | null;
}

const PROCESSING_TIME = /"dataHoraProcessamento"\s*:\s*"([0-9T:.\-+Z]{19,35})"/;
const MS_PER_SECOND = 1000;
const HALF = 2;

export const CLOCK_MONITOR = 'CLOCK_MONITOR';

export function processingTimeFrom(body: Buffer): Date | null {
  const match = PROCESSING_TIME.exec(body.toString('utf8'));
  if (!match) return null;
  const parsed = new Date(match[1]);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function clockSample(
  sentAt: Date,
  receivedAt: Date,
  serverAt: Date,
): ClockSample | null {
  const roundTrip = receivedAt.getTime() - sentAt.getTime();
  if (roundTrip < 0 || roundTrip > CLOCK_POLICY.MAX_ROUND_TRIP_MS) return null;

  const midpoint = sentAt.getTime() + roundTrip / HALF;
  return { skewMs: midpoint - serverAt.getTime(), measuredAt: receivedAt };
}

function exceeds(sample: ClockSample, limitMs: number): boolean {
  return Math.abs(sample.skewMs) > limitMs;
}

export function assessClock(samples: readonly ClockSample[]): ClockAssessment {
  const latest = samples[samples.length - 1];
  if (!latest) {
    return {
      status: CLOCK_STATUS.UNKNOWN,
      skewSeconds: null,
      measuredAt: null,
    };
  }

  const recent = samples.slice(-CLOCK_POLICY.CONSECUTIVE_TO_BLOCK);
  const blocked =
    recent.length === CLOCK_POLICY.CONSECUTIVE_TO_BLOCK &&
    recent.every((sample) => exceeds(sample, CLOCK_POLICY.BLOCK_MS));
  const status = blocked
    ? CLOCK_STATUS.BLOCKED
    : exceeds(latest, CLOCK_POLICY.WARNING_MS)
      ? CLOCK_STATUS.WARNING
      : CLOCK_STATUS.OK;

  return {
    status,
    skewSeconds: Math.round(latest.skewMs / MS_PER_SECOND),
    measuredAt: latest.measuredAt.toISOString(),
  };
}

export interface ClockMonitor {
  record(sample: ClockSample): void;
  assessment(): ClockAssessment;
}

@Injectable()
export class MemoryClockMonitor implements ClockMonitor {
  private samples: ClockSample[] = [];

  record(sample: ClockSample): void {
    this.samples = [...this.samples, sample].slice(
      -CLOCK_POLICY.CONSECUTIVE_TO_BLOCK,
    );
  }

  assessment(): ClockAssessment {
    return assessClock(this.samples);
  }
}
