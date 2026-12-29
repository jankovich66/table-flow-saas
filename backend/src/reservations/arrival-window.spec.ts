import { arrivalDeadlineOf } from './arrival-window';

const at = (time: string) => new Date(`2027-01-15T${time}:00Z`);

describe('arrivalDeadlineOf', () => {
  const reservation = {
    startTime: at('19:00'),
    endTime: at('21:00'),
    arrivalDeadline: null,
  };

  it('računa se od početka termina', () => {
    expect(arrivalDeadlineOf(reservation, 15)).toEqual(at('19:15'));
  });

  it('ponovo pokrenut rok ima prednost', () => {
    const restarted = { ...reservation, arrivalDeadline: at('19:50') };
    expect(arrivalDeadlineOf(restarted, 15)).toEqual(at('19:50'));
  });

  it('nikad ne prelazi kraj termina', () => {
    const restarted = { ...reservation, arrivalDeadline: at('21:10') };
    expect(arrivalDeadlineOf(restarted, 15)).toEqual(at('21:00'));
  });

  it('isključen No-Show nema rok', () => {
    const restarted = { ...reservation, arrivalDeadline: at('19:50') };
    expect(arrivalDeadlineOf(restarted, null)).toBeNull();
  });
});
