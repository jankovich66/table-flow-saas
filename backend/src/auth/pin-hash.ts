import { createHmac } from 'node:crypto';
import { jwtSecret } from './jwt-secret';

export const PIN_FORMAT = /^\d{4}$/;

/**
 * PIN ima samo 10.000 vrednosti, pa bi se i spor heš iz ukradene baze brzo
 * pogodio. Zato zavisi od tajne koje u bazi nema. Isti PIN u istom lokalu daje
 * istu vrednost, što bazi omogućava da garantuje da je jedinstven.
 */
export function hashPin(restaurantId: string, pin: string): string {
  const key = createHmac('sha256', jwtSecret()).update('pos-pin').digest();
  return createHmac('sha256', key)
    .update(`${restaurantId}:${pin}`)
    .digest('base64url');
}
