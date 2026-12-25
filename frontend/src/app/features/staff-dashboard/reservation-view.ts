import { ReservationStatus, StaffReservation } from '../../core/models/api.models';

/** Mapa prikazuje sto kao zauzet i ako rezervacija počinje za manje od ovoga. */
export const CURRENT_WINDOW_MINUTES = 15;
const WINDOW_MS = CURRENT_WINDOW_MINUTES * 60_000;

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  HELD: 'Čeka potvrdu',
  CONFIRMED: 'Rezervisano',
  WALK_IN: 'Walk-in',
  CANCELLED: 'Otkazano',
  COMPLETED: 'Završeno',
};

export function isOpen({ status }: StaffReservation): boolean {
  return status === 'HELD' || status === 'CONFIRMED' || status === 'WALK_IN';
}

export function guestLabel({ guestName, status }: StaffReservation): string {
  if (guestName) return guestName;
  return status === 'WALK_IN' ? 'Gost bez rezervacije' : 'Gost popunjava podatke';
}

/** Rezervacija zbog koje je sto sada zauzet. */
export function currentFor(
  reservations: StaffReservation[],
  tableId: string,
  now: number,
): StaffReservation | null {
  return (
    openFor(reservations, tableId).find(
      (r) => Date.parse(r.startTime) < now + WINDOW_MS && Date.parse(r.endTime) > now,
    ) ?? null
  );
}

/** Prva sledeća rezervacija stola. */
export function nextFor(
  reservations: StaffReservation[],
  tableId: string,
  now: number,
): StaffReservation | null {
  return openFor(reservations, tableId).find((r) => Date.parse(r.startTime) > now) ?? null;
}

/** Na čekanju ili u toku, odvojeno od završenih i onih kojima je vreme prošlo. */
export function splitByRelevance(reservations: StaffReservation[], now: number) {
  const visible = reservations.filter((r) => r.status !== 'CANCELLED');
  const isActive = (r: StaffReservation) => isOpen(r) && Date.parse(r.endTime) > now;
  return { active: visible.filter(isActive), past: visible.filter((r) => !isActive(r)) };
}

function openFor(reservations: StaffReservation[], tableId: string): StaffReservation[] {
  return reservations
    .filter((r) => r.tableId === tableId && isOpen(r))
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}
