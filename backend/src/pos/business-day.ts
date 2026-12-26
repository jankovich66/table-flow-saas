import { addDays, toInstant, toLocal } from '../common/local-time';

export interface DayHours {
  openingTime: string;
  closingTime: string;
}

/**
 * Lokal koji se zatvara u ponoć ili kasnije vodi noćne račune na dan kada je
 * smena počela, pa mu dan traje od otvaranja do otvaranja. Ostalima, i onima
 * koji rade non-stop, dan počinje u ponoć.
 */
export function dayStartsAt({ openingTime, closingTime }: DayHours): string {
  return closingTime < openingTime ? openingTime : '00:00';
}

/** Radni dan kome trenutak pripada, kao YYYY-MM-DD. */
export function businessDate(instant: Date, hours: DayHours): string {
  const { date, time } = toLocal(instant);
  return time < dayStartsAt(hours) ? addDays(date, -1) : date;
}

/** Od početka prvog do početka dana posle poslednjeg (isključivo). */
export function businessRange(
  from: string,
  to: string,
  hours: DayHours,
): { start: Date; end: Date } {
  const time = dayStartsAt(hours);
  return {
    start: toInstant({ date: from, time }),
    end: toInstant({ date: addDays(to, 1), time }),
  };
}
