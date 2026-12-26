import { MAX_WRONG_PINS, PIN_BLOCK_MS, PinAttempts } from './pin-attempts';

describe('PinAttempts', () => {
  const fail = (attempts: PinAttempts, count: number, now: number) => {
    for (let i = 0; i < count; i++) expect(attempts.start('a', now)).toBe(true);
  };

  it('posle pet grešaka čeka punih 5 minuta, samo u tom lokalu', () => {
    const attempts = new PinAttempts();
    fail(attempts, MAX_WRONG_PINS - 1, 0);
    fail(attempts, 1, PIN_BLOCK_MS - 1);
    expect(attempts.start('a', PIN_BLOCK_MS + 1)).toBe(false);
    expect(attempts.start('b', PIN_BLOCK_MS + 1)).toBe(true);
    expect(attempts.start('a', 2 * PIN_BLOCK_MS - 2)).toBe(false);
    expect(attempts.start('a', 2 * PIN_BLOCK_MS)).toBe(true);
  });

  it('tačan PIN ne briše ranije greške', () => {
    const attempts = new PinAttempts();
    fail(attempts, MAX_WRONG_PINS - 1, 0);
    fail(attempts, 1, 1);
    attempts.forgive('a');
    fail(attempts, 1, 2);
    expect(attempts.start('a', 3)).toBe(false);
  });
});
