const BRAZIL_UTC_OFFSET_HOURS = 3;
const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;
const BRAZIL_OFFSET_SUFFIX = '-03:00';
const ISO_DATE_TIME_LENGTH = 19;

export function formatBrazilDateTime(value: Date): string {
  const shifted = new Date(
    value.getTime() - BRAZIL_UTC_OFFSET_HOURS * MILLISECONDS_PER_HOUR,
  );

  return `${shifted.toISOString().slice(0, ISO_DATE_TIME_LENGTH)}${BRAZIL_OFFSET_SUFFIX}`;
}
