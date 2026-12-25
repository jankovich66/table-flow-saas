/** Svi termini su po vremenu restorana, bez obzira na zonu korisnika. */
export const TIME_ZONE = 'Europe/Belgrade';
export const SLOT_MINUTES = 120;

const HOUR_MS = 3_600_000;
const DAY_MINUTES = 24 * 60;

export interface SlotSelection {
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
}

const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});
const longDateFormat = new Intl.DateTimeFormat('sr-Latn-RS', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const offsetFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  timeZoneName: 'longOffset',
});

export function toSelection(instant: Date | string): SlotSelection {
  const date = new Date(instant);
  return { date: dateFormat.format(date), time: timeFormat.format(date) };
}

export function nextFullHour(now: Date): SlotSelection {
  return toSelection(new Date(Math.ceil(now.getTime() / HOUR_MS) * HOUR_MS));
}

/** Trenutak u ISO obliku sa `Z`, pa u URL-u nema problematičnog znaka `+`. */
export function toInstant({ date, time }: SlotSelection): string {
  const wallClock = Date.parse(`${date}T${time}:00Z`);
  // Drugi korak ispravlja pomeraj oko prelaska na letnje/zimsko vreme.
  const guess = wallClock - offsetMs(wallClock);
  return new Date(wallClock - offsetMs(guess)).toISOString();
}

export function slotEnd(startIso: string): string {
  return new Date(Date.parse(startIso) + SLOT_MINUTES * 60_000).toISOString();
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

/** Da li ceo termin staje u radno vreme, i kada se radi posle ponoći. */
export function fitsOpeningHours(time: string, opening: string, closing: string): boolean {
  const open = toMinutes(opening);
  const close = toMinutes(closing) <= open ? toMinutes(closing) + DAY_MINUTES : toMinutes(closing);
  const start = toMinutes(time);
  return [start, start + DAY_MINUTES].some((s) => s >= open && s + SLOT_MINUTES <= close);
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function offsetMs(timestamp: number): number {
  const name = offsetFormat
    .formatToParts(timestamp)
    .find((part) => part.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  if (!match) return 0;
  const [, sign, hours, minutes] = match;
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
}
