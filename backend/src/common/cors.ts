import 'dotenv/config';

/** Isti origin-i važe za HTTP i WebSocket. */
export function corsOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? 'http://localhost:4200')
    .split(',')
    .map((origin) => origin.trim());
}
