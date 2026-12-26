import { businessDate, businessRange, dayStartsAt } from './business-day';

const evening = { openingTime: '18:00', closingTime: '02:00' };
const midnight = { openingTime: '09:00', closingTime: '00:00' };
const daytime = { openingTime: '08:00', closingTime: '23:00' };
const nonStop = { openingTime: '00:00', closingTime: '00:00' };

describe('Ugostiteljski radni dan', () => {
  it('počinje otvaranjem samo kada smena stiže do ponoći', () => {
    expect([evening, midnight, daytime, nonStop].map(dayStartsAt)).toEqual([
      '18:00',
      '09:00',
      '00:00',
      '00:00',
    ]);
  });

  it('noćni račun pripada danu kada je smena počela', () => {
    const night = new Date('2027-01-15T23:30:00Z'); // 00:30 u Beogradu
    expect(businessDate(night, evening)).toBe('2027-01-15');
    expect(businessDate(night, midnight)).toBe('2027-01-15');
    expect(businessDate(night, daytime)).toBe('2027-01-16');
    expect(businessDate(new Date('2027-01-16T17:00:00Z'), evening)).toBe(
      '2027-01-16',
    );
  });

  it('dan promene vremena traje 23, odnosno 25 sati', () => {
    const hours = (date: string) => {
      const { start, end } = businessRange(date, date, daytime);
      return (end.getTime() - start.getTime()) / 3_600_000;
    };
    expect(hours('2027-03-28')).toBe(23);
    expect(hours('2027-10-31')).toBe(25);
    expect(hours('2027-01-15')).toBe(24);
  });

  it('period obuhvata i poslednji dan', () => {
    const { start, end } = businessRange('2027-01-01', '2027-01-31', evening);
    expect(start.toISOString()).toBe('2027-01-01T17:00:00.000Z');
    expect(end.toISOString()).toBe('2027-02-01T17:00:00.000Z');
  });
});
