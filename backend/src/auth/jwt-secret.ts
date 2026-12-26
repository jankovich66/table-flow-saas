const MIN_SECRET_LENGTH = 32;

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET mora imati najmanje ${MIN_SECRET_LENGTH} znaka (vidi .env.example)`,
    );
  }
  return secret;
}
