import { ReservationStatus, StaffReservation } from '../../core/models/api.models';

/** Mapa prikazuje sto kao zauzet i ako rezervacija počinje za manje od ovoga. */
export const CURRENT_WINDOW_MINUTES = 15;
const WINDOW_MS = CURRENT_WINDOW_MINUTES * 60_000;

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  HELD: 'Čeka potvrdu',
  CONFIRMED: 'Rezervisano',
  SEATED: 'Gost je za stolom',
  WALK_IN: 'Walk-in',
  CANCELLED: 'Otkazano',
  COMPLETED: 'Završeno',
  NO_SHOW: 'Nije se pojavio',
};

/** Status za prikaz; vidi se i kada je gost sam potvrdio dolazak. */
export function statusText({ status, checkInMethod }: StaffReservation): string {
  return status === 'SEATED' && checkInMethod === 'QR'
    ? `${STATUS_LABEL.SEATED}, potvrđeno preko QR-a`
    : STATUS_LABEL[status];
}

export function isOpen(reservation: StaffReservation): boolean {
  const { status } = reservation;
  return status === 'HELD' || status === 'CONFIRMED' || isSeated(reservation);
}

/** Gost je za stolom. */
export function isSeated({ status }: StaffReservation): boolean {
  return status === 'SEATED' || status === 'WALK_IN';
}

const MAX_STAY_MS = 8 * 60 * 60_000;

/** Isto pravilo kao na serveru: razlog zbog koga produženje nije moguće. */
export function extensionBlockedBy(
  reservation: StaffReservation,
  following: StaffReservation | null,
  closesAt: string | null,
  minutes: number,
  now: number,
): 'reservation' | 'closing' | 'limit' | null {
  const end = Math.max(Date.parse(reservation.endTime), now) + minutes * 60_000;
  if (following && Date.parse(following.startTime) < end) return 'reservation';
  if (closesAt && Date.parse(closesAt) < end) return 'closing';
  return end > Date.parse(reservation.startTime) + MAX_STAY_MS ? 'limit' : null;
}

/** Prva rezervacija istog stola posle date. */
export function followingFor(
  reservations: StaffReservation[],
  { id, tableId, endTime }: StaffReservation,
): StaffReservation | null {
  return (
    openFor(reservations, tableId).find(
      (r) => r.id !== id && Date.parse(r.startTime) >= Date.parse(endTime),
    ) ?? null
  );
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
