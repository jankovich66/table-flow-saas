import { isEasyCode, newReservationCode } from './reservation-code';

describe('kod rezervacije', () => {
  it('prepoznaje kodove koji se lako pogađaju', () => {
    for (const code of ['1111', '1212', '1234', '6789', '4321', '9876']) {
      expect(isEasyCode(code)).toBe(true);
    }
    for (const code of ['4958', '1221', '1235', '1000']) {
      expect(isEasyCode(code)).toBe(false);
    }
  });

  it('uvek ima četiri cifre i nikad nije lak', () => {
    for (let i = 0; i < 5000; i++) {
      const code = newReservationCode();
      expect(code).toMatch(/^[1-9]\d{3}$/);
      expect(isEasyCode(code)).toBe(false);
    }
  });
});
