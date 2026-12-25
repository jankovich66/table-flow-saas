import { addDays, toInstant, toLocal } from './local-time';

/** Ista pravila kao backend/src/reservations/opening-hours.ts; server ima poslednju reč. */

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
export function closingAfter(hours: OpeningHours, startTime: Date): Date | null {
  if (isNonStop(hours)) return null;
  const window = windowsAround(hours, startTime).find(({ close }) => startTime < close);
  return window?.close ?? null;
}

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

/** Prvo sledeće otvaranje posle datog trenutka. */
export function nextOpening(hours: OpeningHours, instant: Date): Date | null {
  return windowsAround(hours, instant).find(({ open }) => open > instant)?.open ?? null;
}
