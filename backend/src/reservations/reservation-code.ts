import { randomInt } from 'node:crypto';

const DIGITS = '0123456789';
const DIGITS_BACK = '9876543210';

/** Kod koji gost kaže konobaru; bez onih koje bi svako prvo probao. */
export function newReservationCode(): string {
  let code: string;
  do {
    code = String(randomInt(1000, 10_000));
  } while (isEasyCode(code));
  return code;
}

/** 1111, 1212, 1234 i 4321; isto pravilo kao u migraciji. */
export function isEasyCode(code: string): boolean {
  return (
    code.slice(0, 2) === code.slice(2) ||
    DIGITS.includes(code) ||
    DIGITS_BACK.includes(code)
  );
}
