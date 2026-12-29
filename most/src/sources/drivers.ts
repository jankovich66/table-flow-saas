import { existsSync } from 'node:fs';
import type { DatabaseKind, DatabaseLink } from '../settings.js';
import { hasCode } from '../errors.js';

export type Row = Record<string, unknown>;

/** Veza sa bazom kase, samo za čitanje gde god baza to ume. */
export interface Driver {
  query(sql: string): Promise<Row[]>;
  close(): Promise<void>;
}

export const QUERY_TIMEOUT_MS = 8_000;

const DEFAULT_HOST = '127.0.0.1';

/** Paket se učitava tek kada zatreba: većina lokala ne čita bazu. */
async function optional<T>(name: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!hasCode(error, 'ERR_MODULE_NOT_FOUND')) throw error;
    throw new Error(`Nedostaje paket ${name}. U folderu most pokreni: npm install`, {
      cause: error,
    });
  }
}

export const DRIVERS: Record<DatabaseKind, (link: DatabaseLink) => Driver> = {
  sqlite: ({ fajl = '' }) => ({
    async query(sql) {
      if (!existsSync(fajl)) throw new Error(`Baza kase ne postoji: ${fajl}`);
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(fajl, { readOnly: true });
      try {
        db.exec('PRAGMA busy_timeout = 2000');
        return db.prepare(sql).all() as Row[];
      } finally {
        db.close();
      }
    },
    close: () => Promise.resolve(),
  }),

  firebird: (link) => ({
    async query(sql) {
      const { default: firebird } = await optional('node-firebird', () => import('node-firebird'));
      // Nova veza za svako čitanje: ne drži otvorenu transakciju, koja bi u
      // Firebird-u vremenom usporila kasu.
      const db = await promisify<import('node-firebird').Database>((done) =>
        firebird.attach(
          {
            host: link.server ?? DEFAULT_HOST,
            port: link.port ?? 3050,
            database: link.fajl,
            user: link.korisnik,
            password: link.lozinka,
            encoding: (link.kodnaStrana ?? 'UTF8') as import('node-firebird').SupportedCharacterSet,
            lowercase_keys: false,
          },
          done,
        ),
      );
      try {
        // SNAPSHOT vidi poslednje potvrđeno stanje i nikad ne čeka kasu.
        const transaction = await promisify<import('node-firebird').Transaction>((done) =>
          db.transaction({ isolation: firebird.ISOLATION_REPEATABLE_READ, readOnly: true }, done),
        );
        try {
          return await promisify<Row[]>((done) =>
            transaction.query(sql, [], (error: unknown, rows: unknown) =>
              done(error, rows as Row[]),
            ),
          );
        } finally {
          await promisify<void>((done) => transaction.rollback((error) => done(error)));
        }
      } finally {
        await promisify<void>((done) => db.detach((error) => done(error)));
      }
    },
    close: () => Promise.resolve(),
  }),

  sqlserver: (link) => {
    let pool: import('mssql').ConnectionPool | undefined;
    return {
      async query(sql) {
        const { default: mssql } = await optional('mssql', () => import('mssql'));
        pool ??= await new mssql.ConnectionPool({
          server: link.server ?? DEFAULT_HOST,
          ...(link.instanca ? {} : { port: link.port ?? 1433 }),
          database: link.baza,
          user: link.korisnik,
          password: link.lozinka,
          pool: { max: 1, min: 0 },
          requestTimeout: QUERY_TIMEOUT_MS,
          options: {
            instanceName: link.instanca,
            appName: 'Table Flow most',
            readOnlyIntent: true,
            // SQL Server u lokalu obično nema pravi sertifikat.
            encrypt: false,
            trustServerCertificate: true,
            useUTC: false,
          },
        }).connect();
        try {
          // Kratko čekanje na zaključan red: kasa uvek ima prednost.
          const { recordset } = await pool.request().query<Row>(`SET LOCK_TIMEOUT 1500; ${sql}`);
          return [...recordset];
        } catch (error) {
          const broken = pool;
          pool = undefined;
          await broken.close().catch(() => undefined);
          throw error;
        }
      },
      async close() {
        await pool?.close();
        pool = undefined;
      },
    };
  },

  mysql: (link) => {
    let connection: import('mysql2/promise').Connection | undefined;
    return {
      async query(sql) {
        const mysql = await optional('mysql2', () => import('mysql2/promise'));
        if (!connection) {
          connection = await mysql.createConnection({
            host: link.server ?? DEFAULT_HOST,
            port: link.port ?? 3306,
            database: link.baza,
            user: link.korisnik,
            password: link.lozinka,
            timezone: 'local',
          });
          // Prekid veze stiže i mimo upita; sledeće čitanje se ponovo povezuje.
          connection.on('error', () => (connection = undefined));
        }
        const current = connection;
        try {
          await current.query('START TRANSACTION READ ONLY');
          const [rows] = await current.query(sql);
          await current.query('COMMIT');
          return rows as Row[];
        } catch (error) {
          current.destroy();
          connection = undefined;
          throw error;
        }
      },
      async close() {
        await connection?.end();
        connection = undefined;
      },
    };
  },

  postgres: (link) => {
    let client: import('pg').Client | undefined;
    return {
      async query(sql) {
        const { default: pg } = await optional('pg', () => import('pg'));
        if (!client) {
          client = new pg.Client({
            host: link.server ?? DEFAULT_HOST,
            port: link.port ?? 5432,
            database: link.baza,
            user: link.korisnik,
            password: link.lozinka,
            application_name: 'Table Flow most',
            options: '-c default_transaction_read_only=on',
          });
          client.on('error', () => (client = undefined));
          try {
            await client.connect();
          } catch (error) {
            client = undefined;
            throw error;
          }
        }
        const current = client;
        try {
          return (await current.query<Row>(sql)).rows;
        } catch (error) {
          client = undefined;
          await current.end().catch(() => undefined);
          throw error;
        }
      },
      async close() {
        await client?.end();
        client = undefined;
      },
    };
  },
};

function promisify<T>(run: (done: (error: unknown, result?: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    run((error, result) => {
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else resolve(result as T);
    });
  });
}
