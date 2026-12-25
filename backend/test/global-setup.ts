import { execSync } from 'node:child_process';
import { Client } from 'pg';
import { TEST_DATABASE, testDatabaseUrl } from './test-database';

/** Pravi test bazu ako ne postoji i primenjuje sve migracije. */
export default async function globalSetup(): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl('postgres') });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DATABASE],
    );
    if (!rowCount) {
      await client.query(`CREATE DATABASE "${TEST_DATABASE}"`);
    }
  } finally {
    await client.end();
  }

  execSync('npx prisma migrate deploy', {
    // DIRECT_URL iz .env fajla bi migracije poslao na pogrešnu bazu.
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl(),
      DIRECT_URL: '',
    },
    stdio: 'pipe',
  });
}
