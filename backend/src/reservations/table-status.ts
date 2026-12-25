import { ReservationStatus } from '../generated/prisma/enums';

export enum TableStatus {
  FREE = 'FREE',
  HELD = 'HELD',
  RESERVED = 'RESERVED',
  OCCUPIED = 'OCCUPIED',
}

export interface TimeSlot {
  startTime: Date;
  endTime: Date;
}

export interface BlockingReservation extends TimeSlot {
  status: ReservationStatus;
  expiresAt: Date | null;
}

export interface TableState {
  status: TableStatus;
  occupiedUntil: Date | null;
  expiresAt: Date | null;
}

/**
 * Računa status stola za traženi termin. Očekuje samo rezervacije tog stola
 * koje ga zauzimaju (HELD, CONFIRMED, WALK_IN), uključujući i one posle termina
 * da bi `occupiedUntil` obuhvatio rezervacije koje se nastavljaju jedna na drugu.
 */
export function computeTableState(
  reservations: BlockingReservation[],
  slot: TimeSlot,
): TableState {
  const overlapping = reservations.filter(
    (r) => r.startTime < slot.endTime && r.endTime > slot.startTime,
  );
  if (overlapping.length === 0) {
    return { status: TableStatus.FREE, occupiedUntil: null, expiresAt: null };
  }

  let occupiedUntil = latest(overlapping.map((r) => r.endTime));
  const byStart = [...reservations].sort(
    (a, b) => a.startTime.getTime() - b.startTime.getTime(),
  );
  for (const r of byStart) {
    if (r.startTime <= occupiedUntil && r.endTime > occupiedUntil) {
      occupiedUntil = r.endTime;
    }
  }

  const has = (status: ReservationStatus) =>
    overlapping.some((r) => r.status === status);
  if (has(ReservationStatus.WALK_IN)) {
    return { status: TableStatus.OCCUPIED, occupiedUntil, expiresAt: null };
  }
  if (has(ReservationStatus.CONFIRMED)) {
    return { status: TableStatus.RESERVED, occupiedUntil, expiresAt: null };
  }

  const expirations = overlapping.flatMap((r) => r.expiresAt ?? []);
  return {
    status: TableStatus.HELD,
    occupiedUntil,
    expiresAt: expirations.length > 0 ? latest(expirations) : null,
  };
}

function latest(dates: Date[]): Date {
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}
