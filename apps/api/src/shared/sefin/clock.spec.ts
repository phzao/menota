import {
  assessClock,
  CLOCK_STATUS,
  clockSample,
  processingTimeFrom,
} from './clock';

const at = (iso: string) => new Date(iso);

describe('clock measurement', () => {
  it('reads dataHoraProcessamento from a SEFIN response', () => {
    const body = Buffer.from(
      '{"tipoAmbiente":2,"dataHoraProcessamento":"2026-12-25T10:00:00-03:00"}',
    );

    expect(processingTimeFrom(body)?.toISOString()).toBe(
      '2026-12-25T13:00:00.000Z',
    );
    expect(processingTimeFrom(Buffer.from('{}'))).toBeNull();
  });

  it('measures against the midpoint between send and response', () => {
    const sample = clockSample(
      at('2026-12-25T13:00:40.000Z'),
      at('2026-12-25T13:00:42.000Z'),
      at('2026-12-25T13:00:00.000Z'),
    );

    expect(sample?.skewMs).toBe(41_000);
  });

  it('discards slow round trips', () => {
    expect(
      clockSample(
        at('2026-12-25T13:00:00.000Z'),
        at('2026-12-25T13:00:06.000Z'),
        at('2026-12-25T13:00:03.000Z'),
      ),
    ).toBeNull();
  });
});

describe('clock policy', () => {
  const sample = (skewSeconds: number) => ({
    skewMs: skewSeconds * 1000,
    measuredAt: at('2026-12-25T13:00:00.000Z'),
  });

  it.each([
    [[], CLOCK_STATUS.UNKNOWN],
    [[sample(10)], CLOCK_STATUS.OK],
    [[sample(-45)], CLOCK_STATUS.WARNING],
    [[sample(180)], CLOCK_STATUS.WARNING],
    [[sample(10), sample(180)], CLOCK_STATUS.WARNING],
    [[sample(180), sample(-200)], CLOCK_STATUS.BLOCKED],
  ])('%o is %s', (samples, status) => {
    expect(assessClock(samples).status).toBe(status);
  });
});
