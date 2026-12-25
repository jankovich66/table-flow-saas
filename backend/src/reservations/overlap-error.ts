const EXCLUSION_VIOLATION = '23P01';
const OVERLAP_CONSTRAINT = 'reservation_no_overlap';

/** Prepoznaje Postgres grešku ograničenja reservation_no_overlap. */
export function isOverlapError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.includes(OVERLAP_CONSTRAINT) ||
      error.message.includes(EXCLUSION_VIOLATION))
  );
}
