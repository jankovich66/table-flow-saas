const DURATIONS = [60, 90, 120];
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
  /** Trajanje tačno do sledeće rezervacije, kada ona skraćuje izbor. */
  untilNext: WalkInOption | null;
}

export function walkInOptions(now: number, nextStart: string | null): WalkInOptions {
  const free = nextStart
    ? Math.floor((Date.parse(nextStart) - now - LATENCY_MS) / MINUTE_MS)
    : Infinity;
  const fixed = DURATIONS.map((minutes) => ({
    minutes,
    endsAt: new Date(now + minutes * MINUTE_MS).toISOString(),
    available: minutes <= free,
  }));
  const limited = fixed.some((option) => !option.available);
  return {
    fixed,
    untilNext:
      nextStart && limited && free >= MIN_MINUTES
        ? { minutes: free, endsAt: nextStart, available: true }
        : null,
  };
}
