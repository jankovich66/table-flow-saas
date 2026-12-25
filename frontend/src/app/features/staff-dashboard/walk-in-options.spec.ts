import { walkInOptions } from './walk-in-options';

const NOW = Date.parse('2027-01-15T18:00:00Z');
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const available = (next: string | null) => walkInOptions(NOW, next).fixed.map((o) => o.available);

describe('walkInOptions', () => {
  it('bez sledeće rezervacije nudi sva trajanja', () => {
    expect(available(null)).toEqual([true, true, true]);
    expect(walkInOptions(NOW, null).untilNext).toBeNull();
  });

  it('isključuje trajanja koja bi prešla u rezervaciju', () => {
    expect(available(inMinutes(95))).toEqual([true, true, false]);
    expect(walkInOptions(NOW, inMinutes(95)).untilNext).toEqual({
      minutes: 94,
      endsAt: inMinutes(95),
      available: true,
    });
  });

  it('ostavlja prostor za kašnjenje zahteva na tačnoj granici', () => {
    expect(available(inMinutes(60))).toEqual([false, false, false]);
    expect(walkInOptions(NOW, inMinutes(60)).untilNext?.minutes).toBe(59);
  });

  it('ne nudi trajanje kraće od 15 minuta', () => {
    expect(walkInOptions(NOW, inMinutes(15)).untilNext).toBeNull();
  });
});
