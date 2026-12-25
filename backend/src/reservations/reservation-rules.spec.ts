import { ReservationStatus } from '../generated/prisma/enums';
import { canTransition } from './reservation-rules';

const { HELD, CONFIRMED, WALK_IN, CANCELLED, COMPLETED } = ReservationStatus;

describe('canTransition', () => {
  it.each([
    [HELD, CANCELLED, true],
    [HELD, COMPLETED, false],
    [CONFIRMED, COMPLETED, true],
    [CONFIRMED, CANCELLED, true],
    [WALK_IN, COMPLETED, true],
    [CANCELLED, COMPLETED, false],
    [COMPLETED, CANCELLED, false],
  ])('%s -> %s: %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });
});
