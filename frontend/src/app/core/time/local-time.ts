/** Svi restorani su za sada u istoj vremenskoj zoni. */
export const RESTAURANT_TIME_ZONE = 'Europe/Belgrade';

export interface LocalTime {
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
}

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: RESTAURANT_TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: RESTAURANT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});
const offsetFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: RESTAURANT_TIME_ZONE,
  timeZoneName: 'longOffset',
});

export function toLocal(instant: Date): LocalTime {
  return { date: dateFormat.format(instant), time: timeFormat.format(instant) };
}

export function toInstant({ date, time }: LocalTime): Date {
  const wallClock = Date.parse(`${date}T${time}:00Z`);
  // Drugi korak ispravlja pomeraj oko prelaska na letnje/zimsko vreme.
  const guess = wallClock - offsetMs(wallClock);
  return new Date(wallClock - offsetMs(guess));
}

export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function offsetMs(timestamp: number): number {
  const name = offsetFormat
    .formatToParts(timestamp)
    .find((part) => part.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  if (!match) return 0;
  const [, sign, hours, minutes] = match;
  const total = Number(hours) * 60 + Number(minutes);
  return (sign === '-' ? -total : total) * 60_000;
}
