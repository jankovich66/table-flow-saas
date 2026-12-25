import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Samo za migracije: idu mimo pooler-a kada baza ima posebnu adresu.
    // `prisma generate` ne zahteva bazu, pa ne sme da padne bez .env fajla.
    url: process.env.DIRECT_URL || (process.env.DATABASE_URL ?? ''),
  },
});
