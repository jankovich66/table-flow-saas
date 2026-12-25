import { addDays, toInstant, toLocal } from '../common/local-time';

/** Sva vremena su "HH:mm" po lokalnom vremenu restorana. */
export interface OpeningHours {
  openingTime: string;
  /** Može biti i posle ponoći; isto kao otvaranje znači rad non-stop. */
  closingTime: string;
  /** Posle ovog vremena gosti se ne primaju; null ako nema ograničenja. */
  lastSeatingTime: string | null;
}

export type HoursProblem = 'closed' | 'last-seating' | 'ends-late';

interface ServiceWindow {
  open: Date;
  close: Date;
  lastSeating: Date;
}

/** Zašto termin ne staje u radno vreme, ili null ako staje. */
export function checkOpeningHours(
  hours: OpeningHours,
  startTime: Date,
  endTime: Date,
): HoursProblem | null {
  const window = windowsAround(hours, startTime).find(
    ({ open, close }) => open <= startTime && startTime < close,
  );
  if (!window) return 'closed';
  if (startTime > window.lastSeating) return 'last-seating';
  return !isNonStop(hours) && endTime > window.close ? 'ends-late' : null;
}

/**
 * Zatvaranje kojim se završava smena u kojoj je boravak počeo; null za rad
 * non-stop. Gost primljen malo pre otvaranja pripada smeni koja tek počinje.
 */
export function closingAfter(
  hours: OpeningHours,
  startTime: Date,
): Date | null {
  if (isNonStop(hours)) return null;
  const window = windowsAround(hours, startTime).find(
    ({ close }) => startTime < close,
  );
  return window?.close ?? null;
}

/** Da li podešavanja uopšte ostavljaju mesta za bar jednu rezervaciju. */
export function allowsAnyReservation(
  hours: OpeningHours,
  durationMinutes: number,
): boolean {
  const length = minutesAfterOpening(hours, hours.closingTime) || DAY_MINUTES;
  const lastSeating = hours.lastSeatingTime
    ? minutesAfterOpening(hours, hours.lastSeatingTime)
    : 0;
  return (
    lastSeating < length && (isNonStop(hours) || durationMinutes <= length)
  );
}

const DAY_MINUTES = 24 * 60;

function isNonStop({ openingTime, closingTime }: OpeningHours): boolean {
  return openingTime === closingTime;
}

/** Smene započete dan ranije, istog dana i sutra, redom. */
function windowsAround(hours: OpeningHours, instant: Date): ServiceWindow[] {
  const { date } = toLocal(instant);
  return [-1, 0, 1].map((days) => serviceWindow(hours, addDays(date, days)));
}

function serviceWindow(hours: OpeningHours, date: string): ServiceWindow {
  const { openingTime, closingTime, lastSeatingTime } = hours;
  // Vreme manje od otvaranja pripada narednom kalendarskom danu.
  const close = toInstant({
    date: closingTime <= openingTime ? addDays(date, 1) : date,
    time: closingTime,
  });
  return {
    open: toInstant({ date, time: openingTime }),
    close,
    lastSeating: lastSeatingTime
      ? toInstant({
          date: lastSeatingTime < openingTime ? addDays(date, 1) : date,
          time: lastSeatingTime,
        })
      : close,
  };
}

function minutesAfterOpening(hours: OpeningHours, time: string): number {
  const difference = toMinutes(time) - toMinutes(hours.openingTime);
  return (difference + DAY_MINUTES) % DAY_MINUTES;
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
