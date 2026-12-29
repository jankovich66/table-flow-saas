import { ReservationStatus } from '../generated/prisma/enums';

/** Za nov restoran koji ne navede svoje; isto kao default u bazi. */
export const NEW_RESTAURANT_DURATION_MINUTES = 120;
export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 480;
export const HOLD_MINUTES = 5;
/** Koliko pre početka gost može da se prijavi za sto. */
export const CHECK_IN_EARLY_MINUTES = 15;
/** Sto sa otvorenim računom ne prima goste u narednih ovoliko minuta. */
export const OPEN_ORDER_BLOCK_MINUTES = 15;
/** Gost sam otkazuje najkasnije ovoliko pre početka. */
export const GUEST_CANCEL_MINUTES = 60;
/** Koliko unapred kasa traži potvrdu zbog naredne rezervacije. */
export const GUARD_MINUTES = 120;
/** Kasa ne prima goste kada je do potvrđene rezervacije manje od ovoga. */
export const MIN_BEFORE_RESERVATION_MINUTES = 20;
/** Tolerancija za kašnjenje zahteva i razliku satova. */
export const PAST_START_TOLERANCE_MINUTES = 5;

/** Statusi koji zauzimaju sto; isti skup koristi reservation_no_overlap. */
export const BLOCKING_STATUSES: ReservationStatus[] = [
  ReservationStatus.HELD,
  ReservationStatus.CONFIRMED,
  ReservationStatus.SEATED,
  ReservationStatus.WALK_IN,
];

/** Gost je za stolom. */
export const SEATED_STATUSES: ReservationStatus[] = [
  ReservationStatus.SEATED,
  ReservationStatus.WALK_IN,
];

const ALLOWED_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  HELD: [ReservationStatus.CANCELLED],
  CONFIRMED: [
    ReservationStatus.SEATED,
    ReservationStatus.NO_SHOW,
    ReservationStatus.CANCELLED,
  ],
  SEATED: [ReservationStatus.COMPLETED],
  WALK_IN: [ReservationStatus.COMPLETED, ReservationStatus.CANCELLED],
  CANCELLED: [],
  COMPLETED: [],
  // Gost je ipak stigao, a njegov termin još traje.
  NO_SHOW: [ReservationStatus.SEATED],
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
