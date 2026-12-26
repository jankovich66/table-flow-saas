import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { addMissingMenus } from './menu-data';
import { seedPassword } from './seed-password';

/** Samo cenovnik: raspored, podešavanja i nalozi ostaju kakvi jesu. */
async function main(): Promise<void> {
  // Ista zaštita kao za ceo seed, iako se lozinka ovde ne upisuje.
  seedPassword(process.env);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const added = await prisma.$transaction(
      (tx) => addMissingMenus(tx, process.env.SEED_ONLY),
      { timeout: 30_000 },
    );
    console.log(
      added.length > 0
        ? `Cenovnik je dodat: ${added.join(', ')}.`
        : 'Nijednom test lokalu nije potreban cenovnik; ništa nije menjano.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
