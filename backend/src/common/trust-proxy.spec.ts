import { trustedProxies } from './trust-proxy';

describe('trustedProxies', () => {
  it('prihvata samo broj, a podrazumeva nijedan', () => {
    expect(trustedProxies('')).toBe(0);
    expect(trustedProxies(' 2 ')).toBe(2);
    // "true" bi verovao svakoj adresi koju pošalje klijent.
    expect(() => trustedProxies('true')).toThrow('TRUST_PROXY');
    expect(() => trustedProxies('-1')).toThrow('TRUST_PROXY');
  });
});
