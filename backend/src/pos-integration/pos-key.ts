import { createHash, randomBytes } from 'node:crypto';

const KEY_FORMAT = /^tfk_[\w-]{43}$/;

export function newPosKey(): string {
  return `tfk_${randomBytes(32).toString('base64url')}`;
}

/** Ključ je nasumičan i dugačak, pa mu ne treba spor hash kao lozinki. */
export function hashPosKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** Ključ iz zaglavlja, ili null ako ne liči na naš. */
export function posKeyFrom(authorization: string | undefined): string | null {
  const [scheme, key = ''] = authorization?.split(' ') ?? [];
  return scheme === 'Bearer' && KEY_FORMAT.test(key) ? key : null;
}
