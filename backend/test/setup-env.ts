import { testDatabaseUrl } from './test-database';

// Pre učitavanja aplikacije, da testovi nikad ne diraju razvojnu bazu.
process.env.DATABASE_URL = testDatabaseUrl();
