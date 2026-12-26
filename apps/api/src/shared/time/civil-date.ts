const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_LENGTH = 10;

export function isCivilDate(value: string): boolean {
  if (!CIVIL_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, ISO_DATE_LENGTH) === value
  );
}

export function startsWithCivilDate(value: string): boolean {
  return isCivilDate(value.slice(0, ISO_DATE_LENGTH));
}
