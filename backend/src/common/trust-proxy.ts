/**
 * Broj proxy servera ispred aplikacije. Bez njega svi korisnici iza proxy-ja
 * dele jednu IP adresu, a sa prevelikim brojem korisnik može da je lažira.
 */
export function trustedProxies(value = process.env.TRUST_PROXY ?? ''): number {
  const text = value.trim();
  if (!/^\d*$/.test(text)) {
    throw new Error('TRUST_PROXY mora biti broj proxy servera, npr. 1');
  }
  return Number(text);
}
