const MIN_LENGTH = 12;
/** bcrypt koristi samo prva 72 bajta. */
const MAX_BYTES = 72;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

interface SeedEnv {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  SEED_DEFAULT_PASSWORD?: string;
}

/**
 * Lozinka za sve test naloge iz SEED_DEFAULT_PASSWORD, ili null kada važe
 * lozinke iz koda. One su javne, pa su dozvoljene samo za lokalnu bazu.
 */
export function seedPassword(env: SeedEnv): string | null {
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'Seed sadrži test naloge i ne sme da se pokrene u produkciji',
    );
  }
  const password = env.SEED_DEFAULT_PASSWORD;
  if (!password) {
    if (isLocal(env.DATABASE_URL)) return null;
    throw new Error(
      'Baza nije lokalna: postavi SEED_DEFAULT_PASSWORD za test naloge',
    );
  }
  if (password.length < MIN_LENGTH || Buffer.byteLength(password) > MAX_BYTES) {
    throw new Error(
      `SEED_DEFAULT_PASSWORD mora imati od ${MIN_LENGTH} do ${MAX_BYTES} znakova`,
    );
  }
  return password;
}

function isLocal(databaseUrl = ''): boolean {
  if (!URL.canParse(databaseUrl)) return false;
  const { hostname, searchParams } = new URL(databaseUrl);
  // Parametar "host" ima prednost nad adresom.
  return LOCAL_HOSTS.includes(hostname) && !searchParams.has('host');
}
