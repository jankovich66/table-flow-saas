import { VenueType } from '../../core/models/api.models';
import { checkOpeningHours, closingAfter } from '../../core/time/opening-hours';
import { BookingRules } from '../../core/time/slot-options';

export interface WalkInRules extends BookingRules {
  venueType: VenueType;
}

const DURATIONS: Record<VenueType, number[]> = { RESTAURANT: [60, 90], CAFE: [30, 60, 90] };
/** Najkraće trajanje koje server prihvata. */
const MIN_MINUTES = 15;
const MINUTE_MS = 60_000;
/** Server računa početak malo kasnije od klika. */
const LATENCY_MS = 5_000;

export interface WalkInOption {
  minutes: number;
  endsAt: string;
  available: boolean;
}

export interface WalkInOptions {
  fixed: WalkInOption[];
  /** Trajanje tačno do sledeće rezervacije ili zatvaranja, kada skraćuju izbor. */
  untilLimit: WalkInOption | null;
  /** Restoran sada ne prima goste. */
  refusal: 'closed' | 'last-seating' | null;
}

export function walkInOptions(
  now: number,
  nextStart: string | null,
  rules: WalkInRules,
): WalkInOptions {
  const start = new Date(now);
  const problem = checkOpeningHours(rules, start, start);
  const refusal = problem === 'ends-late' ? null : problem;
  const closesAt = closingAfter(rules, start)?.getTime() ?? Infinity;
  const limit = Math.min(nextStart ? Date.parse(nextStart) : Infinity, closesAt);
  const free = refusal ? 0 : Math.floor((limit - now - LATENCY_MS) / MINUTE_MS);
  const durations = new Set([
    ...DURATIONS[rules.venueType],
    rules.defaultReservationDurationMinutes,
  ]);
  const fixed = [...durations]
    .sort((a, b) => a - b)
    .map((minutes) => ({
      minutes,
      endsAt: new Date(now + minutes * MINUTE_MS).toISOString(),
      available: minutes <= free,
    }));
  const limited = fixed.some((option) => !option.available);
  return {
    fixed,
    refusal,
    untilLimit:
      limited && free >= MIN_MINUTES
        ? { minutes: free, endsAt: new Date(limit).toISOString(), available: true }
        : null,
  };
}
