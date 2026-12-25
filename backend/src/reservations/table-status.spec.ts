import { ReservationStatus } from '../generated/prisma/enums';
import {
  BlockingReservation,
  computeTableState,
  TableStatus,
} from './table-status';

const at = (time: string) => new Date(`2027-01-15T${time}:00Z`);
const slot = { startTime: at('18:00'), endTime: at('20:00') };

function reservation(
  start: string,
  end: string,
  status: ReservationStatus,
  expiresAt: Date | null = null,
): BlockingReservation {
  return { startTime: at(start), endTime: at(end), status, expiresAt };
}

describe('computeTableState', () => {
  it('je FREE kada se rezervacije samo dodiruju sa terminom', () => {
    const state = computeTableState(
      [
        reservation('16:00', '18:00', ReservationStatus.CONFIRMED),
        reservation('20:00', '22:00', ReservationStatus.CONFIRMED),
      ],
      slot,
    );
    expect(state).toEqual({
      status: TableStatus.FREE,
      occupiedUntil: null,
      expiresAt: null,
    });
  });

  it('vraća expiresAt za HELD', () => {
    const expiresAt = at('17:05');
    expect(
      computeTableState(
        [reservation('19:00', '21:00', ReservationStatus.HELD, expiresAt)],
        slot,
      ),
    ).toEqual({
      status: TableStatus.HELD,
      occupiedUntil: at('21:00'),
      expiresAt,
    });
  });

  it('daje prednost OCCUPIED, pa RESERVED, pa HELD', () => {
    const held = reservation('19:30', '20:30', ReservationStatus.HELD);
    const confirmed = reservation(
      '18:30',
      '19:30',
      ReservationStatus.CONFIRMED,
    );
    const walkIn = reservation('17:00', '18:30', ReservationStatus.WALK_IN);

    expect(computeTableState([held, confirmed], slot).status).toBe(
      TableStatus.RESERVED,
    );
    expect(computeTableState([held, confirmed, walkIn], slot).status).toBe(
      TableStatus.OCCUPIED,
    );
  });

  it('occupiedUntil prati spojene rezervacije, ali ne preko pauze', () => {
    const state = computeTableState(
      [
        reservation('23:00', '23:30', ReservationStatus.CONFIRMED),
        reservation('20:00', '22:00', ReservationStatus.CONFIRMED),
        reservation('18:00', '20:00', ReservationStatus.CONFIRMED),
      ],
      slot,
    );
    expect(state.occupiedUntil).toEqual(at('22:00'));
  });
});
