const UNIQUE_VIOLATION = '23505';

function isConstraintViolation(
  candidate: unknown,
  constraint: string,
): boolean {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    'code' in candidate &&
    candidate.code === UNIQUE_VIOLATION &&
    'constraint' in candidate &&
    candidate.constraint === constraint
  );
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (isConstraintViolation(error, constraint)) return true;

  return (
    error instanceof Error && isConstraintViolation(error.cause, constraint)
  );
}
