import { ReservationStatus } from '../generated/prisma/enums';
import { canTransition } from './reservation-rules';

const { HELD, CONFIRMED, SEATED, WALK_IN, CANCELLED, COMPLETED, NO_SHOW } =
  ReservationStatus;

describe('canTransition', () => {
  it.each([
    [HELD, CANCELLED, true],
    [HELD, COMPLETED, false],
    [CONFIRMED, COMPLETED, false],
    [CONFIRMED, SEATED, true],
    [CONFIRMED, NO_SHOW, true],
    [SEATED, COMPLETED, true],
    [SEATED, NO_SHOW, false],
    [CONFIRMED, CANCELLED, true],
    [WALK_IN, COMPLETED, true],
    [CANCELLED, COMPLETED, false],
    [COMPLETED, CANCELLED, false],
  ])('%s -> %s: %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });
});
