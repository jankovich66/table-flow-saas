import { walkInOptions, WalkInRules } from './walk-in-options';

const nonStop: WalkInRules = {
  venueType: 'RESTAURANT',
  openingTime: '00:00',
  closingTime: '00:00',
  lastSeatingTime: null,
  defaultReservationDurationMinutes: 120,
};
const NOW = Date.parse('2027-01-15T18:00:00Z');
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const available = (next: string | null) =>
  walkInOptions(NOW, next, nonStop).fixed.map((o) => o.available);

describe('walkInOptions', () => {
  it('bez sledeće rezervacije nudi sva trajanja', () => {
    expect(available(null)).toEqual([true, true, true]);
    expect(walkInOptions(NOW, null, nonStop).untilLimit).toBeNull();
  });

  it('isključuje trajanja koja bi prešla u rezervaciju', () => {
    expect(available(inMinutes(95))).toEqual([true, true, false]);
    expect(walkInOptions(NOW, inMinutes(95), nonStop).untilLimit).toEqual({
      minutes: 94,
      endsAt: inMinutes(95),
      available: true,
    });
  });

  it('ostavlja prostor za kašnjenje zahteva na tačnoj granici', () => {
    expect(available(inMinutes(60))).toEqual([false, false, false]);
    expect(walkInOptions(NOW, inMinutes(60), nonStop).untilLimit?.minutes).toBe(59);
  });

  it('ne nudi trajanje kraće od 15 minuta', () => {
    expect(walkInOptions(NOW, inMinutes(15), nonStop).untilLimit).toBeNull();
  });

  it('ne prelazi zatvaranje, ni posle ponoći', () => {
    // 19:00 po lokalnom vremenu; zatvara se za 95 minuta.
    const closing = { ...nonStop, openingTime: '09:00', closingTime: '20:35' };
    const options = walkInOptions(NOW, null, closing);
    expect(options.fixed.map((o) => o.available)).toEqual([true, true, false]);
    expect(options.untilLimit).toEqual({ minutes: 94, endsAt: inMinutes(95), available: true });

    const night = { ...nonStop, openingTime: '18:00', closingTime: '01:00' };
    const at2350 = Date.parse('2027-01-15T22:50:00Z');
    expect(walkInOptions(at2350, null, night).untilLimit?.endsAt).toBe('2027-01-16T00:00:00.000Z');
  });

  it('ne nudi ništa kada restoran ne prima goste', () => {
    const closed = { ...nonStop, openingTime: '20:00', closingTime: '02:00' };
    const full = { ...nonStop, lastSeatingTime: '18:30' };
    for (const [rules, refusal] of [
      [closed, 'closed'],
      [full, 'last-seating'],
    ] as const) {
      const options = walkInOptions(NOW, null, rules);
      expect(options.refusal).toBe(refusal);
      expect(options.fixed.some((o) => o.available)).toBeFalse();
      expect(options.untilLimit).toBeNull();
    }
  });

  it('nudi i podrazumevano trajanje restorana', () => {
    const rules = { ...nonStop, defaultReservationDurationMinutes: 75 };
    expect(walkInOptions(NOW, null, rules).fixed.map((o) => o.minutes)).toEqual([60, 75, 90]);
  });

  it('kafić nudi i kratko sedenje', () => {
    const cafe = {
      ...nonStop,
      venueType: 'CAFE' as const,
      defaultReservationDurationMinutes: 60,
    };
    expect(walkInOptions(NOW, null, cafe).fixed.map((o) => o.minutes)).toEqual([30, 60, 90]);
  });
});
