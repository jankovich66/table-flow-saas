import { addDays, toInstant, toLocal } from './local-time';
import { checkOpeningHours, OpeningHours } from './opening-hours';
import { SlotSelection } from './slot';

const STEP_MS = 15 * 60_000;
const MINUTE_MS = 60_000;
/** Koliko dana unapred se traži prvi slobodan termin. */
const LOOKAHEAD_DAYS = 2;

export interface BookingRules extends OpeningHours {
  defaultReservationDurationMinutes: number;
}

/** Server prihvata termin: nije prošao i ceo staje u radno vreme. */
export function isBookable(rules: BookingRules, slot: SlotSelection, now: number): boolean {
  const start = toInstant(slot);
  const end = new Date(start.getTime() + rules.defaultReservationDurationMinutes * MINUTE_MS);
  return start.getTime() >= now && checkOpeningHours(rules, start, end) === null;
}

/** Dozvoljena vremena početka za kalendarski dan, na svakih 15 minuta. */
export function bookableTimes(rules: BookingRules, date: string, now: number): string[] {
  const from = toInstant({ date, time: '00:00' }).getTime();
  const to = toInstant({ date: addDays(date, 1), time: '00:00' }).getTime();
  const times = new Set<string>();
  for (let start = from; start < to; start += STEP_MS) {
    const { time } = toLocal(new Date(start));
    if (isBookable(rules, { date, time }, now)) times.add(time);
  }
  return [...times];
}

/** Prvi dozvoljen termin od datog nadalje. */
export function nextBookable(
  rules: BookingRules,
  from: SlotSelection,
  now: number,
): SlotSelection | null {
  for (let day = 0; day <= LOOKAHEAD_DAYS; day++) {
    const date = addDays(from.date, day);
    const time = bookableTimes(rules, date, now).find((t) => day > 0 || t >= from.time);
    if (time) return { date, time };
  }
  return null;
}
