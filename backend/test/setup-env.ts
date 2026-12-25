import { testDatabaseUrl } from './test-database';

// Pre učitavanja aplikacije, da testovi nikad ne diraju razvojnu bazu.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET = 'samo-za-testove-'.repeat(3);
