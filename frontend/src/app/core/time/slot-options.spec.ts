import { toInstant } from './local-time';
import { BookingRules, bookableTimes, isBookable, nextBookable } from './slot-options';

const DATE = '2027-01-15';
const MORNING = toInstant({ date: DATE, time: '06:00' }).getTime();
const rules = (
  openingTime: string,
  closingTime: string,
  lastSeatingTime: string | null = null,
  defaultReservationDurationMinutes = 120,
): BookingRules => ({
  openingTime,
  closingTime,
  lastSeatingTime,
  defaultReservationDurationMinutes,
});
const edges = (r: BookingRules, now = MORNING) => {
  const times = bookableTimes(r, DATE, now);
  return [times[0], times.at(-1)];
};

describe('Termini u radnom vremenu', () => {
  it('nudi od otvaranja do poslednjeg termina koji se završava pre zatvaranja', () => {
    expect(edges(rules('09:00', '23:00'))).toEqual(['09:00', '21:00']);
    expect(edges(rules('09:00', '00:00'))).toEqual(['09:00', '22:00']);
    expect(edges(rules('09:10', '23:00', null, 90))).toEqual(['09:15', '21:30']);
  });

  it('radi preko ponoći: rani sati pripadaju prethodnoj večeri', () => {
    const night = rules('18:00', '03:00');
    const midnight = toInstant({ date: DATE, time: '00:00' }).getTime();
    const times = bookableTimes(night, DATE, midnight);
    expect(times.filter((t) => t < '12:00')).toEqual(['00:00', '00:15', '00:30', '00:45', '01:00']);
    expect(times.filter((t) => t >= '12:00')[0]).toBe('18:00');
    expect(times.at(-1)).toBe('23:45');
    // Do 01:00: poslednji dvosatni termin je tačno u 23:00.
    expect(edges(rules('18:00', '01:00'), midnight)).toEqual(['18:00', '23:00']);
  });

  it('poštuje poslednji prijem i izostavlja prošla vremena', () => {
    expect(edges(rules('09:00', '23:00', '20:00'))[1]).toBe('20:00');
    const evening = toInstant({ date: DATE, time: '19:01' }).getTime();
    expect(edges(rules('09:00', '23:00'), evening)).toEqual(['19:15', '21:00']);
    expect(bookableTimes(rules('09:00', '23:00'), DATE, evening + 3 * 3_600_000)).toEqual([]);
  });

  it('bira prvi sledeći dozvoljen termin, i sutra', () => {
    const day = rules('09:00', '23:00');
    const late = { date: DATE, time: '22:00' };
    expect(isBookable(day, late, MORNING)).toBeFalse();
    expect(nextBookable(day, late, MORNING)).toEqual({ date: '2027-01-16', time: '09:00' });
    expect(nextBookable(day, { date: DATE, time: '07:00' }, MORNING)?.time).toBe('09:00');
    expect(nextBookable(rules('09:00', '10:00'), late, MORNING)).toBeNull();
  });
});
