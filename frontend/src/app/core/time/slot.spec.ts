import { fitsOpeningHours, formatCountdown, nextFullHour, toInstant, toSelection } from './slot';

describe('slot', () => {
  it('pretvara beogradsko vreme u UTC zimi i leti', () => {
    expect(toInstant({ date: '2026-12-25', time: '19:00' })).toBe('2026-12-25T18:00:00.000Z');
    expect(toInstant({ date: '2026-07-01', time: '19:00' })).toBe('2026-07-01T17:00:00.000Z');
  });

  it('radi oko prelaska na letnje i zimsko vreme', () => {
    expect(toInstant({ date: '2026-03-29', time: '01:30' })).toBe('2026-03-29T00:30:00.000Z');
    expect(toInstant({ date: '2026-03-29', time: '03:30' })).toBe('2026-03-29T01:30:00.000Z');
    expect(toInstant({ date: '2026-10-25', time: '04:00' })).toBe('2026-10-25T03:00:00.000Z');
  });

  it('toSelection je obrnuto od toInstant, i preko ponoći', () => {
    expect(toSelection('2026-12-25T23:30:00.000Z')).toEqual({ date: '2026-12-26', time: '00:30' });
  });

  it('bira najbliži sledeći pun sat', () => {
    expect(nextFullHour(new Date('2026-12-25T17:01:00Z')).time).toBe('19:00');
    expect(nextFullHour(new Date('2026-12-25T22:30:00Z'))).toEqual({
      date: '2026-12-26',
      time: '00:00',
    });
  });

  it('proverava ceo termin u radnom vremenu', () => {
    expect(fitsOpeningHours('21:00', '08:00', '23:00')).toBeTrue();
    expect(fitsOpeningHours('21:30', '08:00', '23:00')).toBeFalse();
    expect(fitsOpeningHours('22:00', '09:00', '00:00')).toBeTrue();
    expect(fitsOpeningHours('00:00', '18:00', '02:00')).toBeTrue();
    expect(fitsOpeningHours('07:00', '09:00', '00:00')).toBeFalse();
  });

  it('formatira odbrojavanje', () => {
    expect(formatCountdown(300_000)).toBe('5:00');
    expect(formatCountdown(8_400)).toBe('0:09');
    expect(formatCountdown(-50)).toBe('0:00');
  });
});
