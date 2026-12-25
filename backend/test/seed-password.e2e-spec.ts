import { seedPassword } from '../prisma/seed-password';

const LOCAL = 'postgresql://u:p@localhost:5436/table_flow';
const REMOTE = 'postgresql://u:p@ep-demo.eu-central-1.aws.neon.tech/db';
const STRONG = 'dugacka-demo-lozinka';

describe('Lozinka test naloga', () => {
  it('lozinke iz koda važe samo za lokalnu bazu', () => {
    expect(seedPassword({ DATABASE_URL: LOCAL })).toBeNull();
    for (const DATABASE_URL of [
      REMOTE,
      `${LOCAL}?host=db.example.com`,
      'postgresql://u:p@localhost.example.com/db',
      'nije-adresa',
      undefined,
    ]) {
      expect(() => seedPassword({ DATABASE_URL })).toThrow(
        'SEED_DEFAULT_PASSWORD',
      );
    }
  });

  it('SEED_DEFAULT_PASSWORD ima prednost, ali mora biti dovoljno duga', () => {
    for (const DATABASE_URL of [LOCAL, REMOTE]) {
      const env = { DATABASE_URL, SEED_DEFAULT_PASSWORD: STRONG };
      expect(seedPassword(env)).toBe(STRONG);
      expect(() =>
        seedPassword({ ...env, SEED_DEFAULT_PASSWORD: 'Admin123!' }),
      ).toThrow('12');
      expect(() =>
        seedPassword({ ...env, SEED_DEFAULT_PASSWORD: 'š'.repeat(40) }),
      ).toThrow('72');
    }
  });

  it('nikad ne radi u produkciji', () => {
    expect(() =>
      seedPassword({
        NODE_ENV: 'production',
        DATABASE_URL: LOCAL,
        SEED_DEFAULT_PASSWORD: STRONG,
      }),
    ).toThrow('produkciji');
  });
});
