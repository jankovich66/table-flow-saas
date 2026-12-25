import { ReservationStatus } from '../generated/prisma/enums';

export const DEFAULT_DURATION_MINUTES = 120;
export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 480;
export const HOLD_MINUTES = 5;
/** Tolerancija za kašnjenje zahteva i razliku satova. */
export const PAST_START_TOLERANCE_MINUTES = 5;

/** Statusi koji zauzimaju sto; isti skup koristi reservation_no_overlap. */
export const BLOCKING_STATUSES: ReservationStatus[] = [
  ReservationStatus.HELD,
  ReservationStatus.CONFIRMED,
  ReservationStatus.WALK_IN,
];

const ALLOWED_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  HELD: [ReservationStatus.CANCELLED],
  CONFIRMED: [ReservationStatus.COMPLETED, ReservationStatus.CANCELLED],
  WALK_IN: [ReservationStatus.COMPLETED, ReservationStatus.CANCELLED],
  CANCELLED: [],
  COMPLETED: [],
};

export function canTransition(
  from: ReservationStatus,
  to: ReservationStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}
