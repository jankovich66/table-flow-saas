import { LocalTime, RESTAURANT_TIME_ZONE, toInstant as toDate, toLocal } from './local-time';

const HOUR_MS = 3_600_000;

/** Svi termini su po vremenu restorana, bez obzira na zonu korisnika. */
export type SlotSelection = LocalTime;

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: RESTAURANT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});
const longDateFormat = new Intl.DateTimeFormat('sr-Latn-RS', {
  timeZone: RESTAURANT_TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export function toSelection(instant: Date | string): SlotSelection {
  return toLocal(new Date(instant));
}

export function nextFullHour(now: Date): SlotSelection {
  return toSelection(new Date(Math.ceil(now.getTime() / HOUR_MS) * HOUR_MS));
}

/** Trenutak u ISO obliku sa `Z`, pa u URL-u nema problematičnog znaka `+`. */
export function toInstant(slot: SlotSelection): string {
  return toDate(slot).toISOString();
}

export function slotEnd(startIso: string, minutes: number): string {
  return new Date(Date.parse(startIso) + minutes * 60_000).toISOString();
}

export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

export function formatLongDate(iso: string): string {
  return longDateFormat.format(new Date(iso));
}

export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
