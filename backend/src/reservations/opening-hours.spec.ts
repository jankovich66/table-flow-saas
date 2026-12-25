import { toInstant } from '../common/local-time';
import {
  allowsAnyReservation,
  checkOpeningHours,
  closingAfter,
  OpeningHours,
} from './opening-hours';

const hours = (
  openingTime: string,
  closingTime: string,
  lastSeatingTime: string | null = null,
): OpeningHours => ({ openingTime, closingTime, lastSeatingTime });
/** "15 22:30" je 15. januar u 22:30 po lokalnom vremenu. */
const at = (text: string, month = '2027-01') => {
  const [day, time] = text.split(' ');
  return toInstant({ date: `${month}-${day}`, time });
};
const check = (h: OpeningHours, start: string, end: string, month?: string) =>
  checkOpeningHours(h, at(start, month), at(end, month));

describe('checkOpeningHours', () => {
  const day = hours('09:00', '23:00');
  const night = hours('18:00', '01:00');

  it.each([
    ['tačno od otvaranja', '15 09:00', '15 11:00', null],
    ['minut pre otvaranja', '15 08:59', '15 10:59', 'closed'],
    ['tačno do zatvaranja', '15 21:00', '15 23:00', null],
    ['minut posle zatvaranja', '15 21:01', '15 23:01', 'ends-late'],
    ['početak u trenutku zatvaranja', '15 23:00', '16 00:00', 'closed'],
    ['usred noći', '15 03:00', '15 05:00', 'closed'],
    ['preko noći do sutrašnje smene', '15 22:00', '16 10:00', 'ends-late'],
  ])('09-23: %s', (_, start, end, expected) => {
    expect(check(day, start, end)).toBe(expected);
  });

  it.each([
    ['prelazi ponoć do zatvaranja', '15 23:00', '16 01:00', null],
    ['minut preko zatvaranja', '15 23:01', '16 01:01', 'ends-late'],
    ['počinje posle ponoći', '16 00:15', '16 00:45', null],
    ['počinje u trenutku zatvaranja', '16 01:00', '16 02:00', 'closed'],
    ['pre otvaranja', '15 17:59', '15 19:00', 'closed'],
  ])('18-01: %s', (_, start, end, expected) => {
    expect(check(night, start, end)).toBe(expected);
  });

  it('zatvaranje u ponoć je kraj istog dana', () => {
    const midnight = hours('09:00', '00:00');
    expect(check(midnight, '15 22:00', '16 00:00')).toBeNull();
    expect(check(midnight, '15 22:01', '16 00:01')).toBe('ends-late');
    expect(check(midnight, '15 00:00', '15 02:00')).toBe('closed');
  });

  it('non-stop nema granicu', () => {
    const nonStop = hours('08:00', '08:00');
    expect(check(nonStop, '15 07:00', '15 09:00')).toBeNull();
    expect(check(nonStop, '15 23:00', '16 01:00')).toBeNull();
  });

  it('poslednji prijem važi zaključno, i posle ponoći', () => {
    const early = hours('09:00', '23:00', '20:00');
    expect(check(early, '15 20:00', '15 22:00')).toBeNull();
    expect(check(early, '15 20:01', '15 22:00')).toBe('last-seating');
    const late = hours('18:00', '03:00', '00:30');
    expect(check(late, '16 00:30', '16 02:30')).toBeNull();
    expect(check(late, '16 00:31', '16 02:30')).toBe('last-seating');
  });

  it('prati lokalno vreme kada se pomera sat', () => {
    // 28. mart 2027: 02:00 postaje 03:00. 25. oktobar 2026: 03:00 postaje 02:00.
    const late = hours('18:00', '04:00');
    expect(check(late, '28 01:00', '28 04:00', '2027-03')).toBeNull();
    expect(check(late, '28 01:00', '28 04:01', '2027-03')).toBe('ends-late');
    expect(check(late, '25 01:00', '25 04:00', '2026-10')).toBeNull();
    expect(check(day, '28 09:00', '28 11:00', '2027-03')).toBeNull();
    expect(check(day, '28 08:59', '28 11:00', '2027-03')).toBe('closed');
  });
});

describe('closingAfter', () => {
  it('vraća kraj smene u kojoj je boravak počeo', () => {
    const night = hours('18:00', '01:00');
    expect(closingAfter(night, at('15 23:30'))).toEqual(at('16 01:00'));
    expect(closingAfter(night, at('16 00:30'))).toEqual(at('16 01:00'));
    // Primljen deset minuta pre otvaranja.
    expect(closingAfter(night, at('16 17:50'))).toEqual(at('17 01:00'));
    expect(closingAfter(hours('08:00', '08:00'), at('15 12:00'))).toBeNull();
  });
});

describe('allowsAnyReservation', () => {
  it.each([
    [hours('18:00', '20:00'), 120, true],
    [hours('18:00', '20:00'), 121, false],
    [hours('18:00', '01:00', '00:30'), 60, true],
    [hours('18:00', '01:00', '01:00'), 60, false],
    [hours('18:00', '01:00', '17:00'), 60, false],
    [hours('00:00', '00:00', '23:00'), 480, true],
  ])('%j uz %i min: %s', (h, duration, expected) => {
    expect(allowsAnyReservation(h, duration)).toBe(expected);
  });
});
