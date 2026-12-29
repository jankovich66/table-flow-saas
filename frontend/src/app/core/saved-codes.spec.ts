import { formatCode, parseCode } from './reservation-code';
import { forgetCode, rememberCode, savedCodeFor } from './saved-codes';

const inMinutes = (count: number) => new Date(Date.now() + count * 60_000).toISOString();
const save = (code: string, start: number, restaurantSlug = 'kafana') =>
  rememberCode({
    restaurantSlug,
    code,
    startTime: inMinutes(start),
    endTime: inMinutes(start + 90),
  });

describe('sačuvani kodovi', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('nudi samo kod koji je u tom lokalu na redu', () => {
    save('4958', 10);
    save('7391', 300);
    save('8260', 0, 'drugi');
    expect(savedCodeFor('kafana')).toBe('4958');
    expect(savedCodeFor('treci')).toBeNull();
  });

  it('zaboravlja otkazane i prošle', () => {
    save('4958', 5);
    forgetCode('kafana', '4958');
    save('7391', -100);
    expect(savedCodeFor('kafana')).toBeNull();
  });

  it('oštećeno skladište nije greška', () => {
    localStorage.setItem('table-flow.codes', '{');
    expect(savedCodeFor('kafana')).toBeNull();
  });

  it('kod se čita i sa razmakom', () => {
    expect(formatCode('4958')).toBe('49 58');
    expect(parseCode(' 49 58 ')).toBe('4958');
    expect(parseCode('495')).toBeNull();
    expect(parseCode('49a8')).toBeNull();
  });
});
