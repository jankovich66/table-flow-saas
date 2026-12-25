import 'dotenv/config';

const TEST_DATABASE = 'table_flow_test';

/** Isti server kao za razvoj, ali uvek posebna baza. */
export function testDatabaseUrl(database = TEST_DATABASE): string {
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.pathname = `/${database}`;
  return url.toString();
}

export { TEST_DATABASE };
