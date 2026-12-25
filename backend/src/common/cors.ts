import 'dotenv/config';

/** Isti origin-i važe za HTTP i WebSocket. */
export function corsOrigins(
  value = process.env.CORS_ORIGIN ?? 'http://localhost:4200',
): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}
