// Pomaže da se u bazi postojeće kase nađe gde su otvoreni računi. Samo čita.
//
//   npm run pregled               tabele koje liče na račune i stolove
//   npm run pregled -- RACUNI     prvih nekoliko redova te tabele
//   npm run pregled -- --upit     izvršava upit iz podešavanja
import { errorText } from './errors.js';
import { readSettings } from './read-settings.js';
import type { DatabaseKind, DatabaseSettings } from './settings.js';
import { DatabaseSource, lowerKeys } from './sources/database.js';
import { DRIVERS } from './sources/drivers.js';

const TABLE_HINTS =
  /ra[cč]un|sto(l|_|$)|table|order|nalog|porud|check|bill|tab(_|s|$)|promet|stavk|gost/i;
const COLUMN_HINTS = /sto|table|otvor|open|zatv|clos|status|vreme|time|datum|date|broj|^id/i;

const COLUMNS: Record<DatabaseKind, string> = {
  sqlite: `SELECT m.name AS tabela, p.name AS kolona
           FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table'`,
  firebird: `SELECT TRIM(f.RDB$RELATION_NAME) AS TABELA, TRIM(f.RDB$FIELD_NAME) AS KOLONA
             FROM RDB$RELATION_FIELDS f JOIN RDB$RELATIONS r ON r.RDB$RELATION_NAME = f.RDB$RELATION_NAME
             WHERE r.RDB$SYSTEM_FLAG = 0 ORDER BY 1, f.RDB$FIELD_POSITION`,
  sqlserver: `SELECT TABLE_NAME AS tabela, COLUMN_NAME AS kolona
              FROM INFORMATION_SCHEMA.COLUMNS ORDER BY TABLE_NAME, ORDINAL_POSITION`,
  mysql: `SELECT TABLE_NAME AS tabela, COLUMN_NAME AS kolona
          FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION`,
  postgres: `SELECT table_name AS tabela, column_name AS kolona
             FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
             ORDER BY table_name, ordinal_position`,
};
const FIRST_ROWS: Record<DatabaseKind, (table: string) => string> = {
  sqlite: (t) => `SELECT * FROM "${t}" LIMIT 5`,
  mysql: (t) => `SELECT * FROM \`${t}\` LIMIT 5`,
  postgres: (t) => `SELECT * FROM "${t}" LIMIT 5`,
  firebird: (t) => `SELECT FIRST 5 * FROM "${t}"`,
  sqlserver: (t) => `SELECT TOP 5 * FROM [${t}]`,
};

async function runQuery(settings: DatabaseSettings): Promise<void> {
  const source = new DatabaseSource(settings);
  try {
    const tabs = await source.readOnce();
    console.table(
      tabs.map(({ id, table, openedAt }) => ({
        racun: id,
        sto: table,
        otvoren: openedAt?.toLocaleString('sr-Latn-RS') ?? 'ne piše',
      })),
    );
    console.log(`Otvorenih računa: ${tabs.length}. Uporedi sa onim što vidiš u kasi.`);
  } finally {
    await source.stop();
  }
}

async function showTables({ baza, veza }: DatabaseSettings, wanted?: string): Promise<void> {
  const driver = DRIVERS[baza](veza);
  try {
    const tables = new Map<string, string[]>();
    for (const row of await driver.query(COLUMNS[baza])) {
      const { tabela, kolona } = lowerKeys(row);
      const name = String(tabela);
      tables.set(name, [...(tables.get(name) ?? []), String(kolona)]);
    }
    if (wanted) {
      // Ime tabele ide u upit, pa sme da bude samo jedno od postojećih.
      const name = [...tables.keys()].find((t) => t.toLowerCase() === wanted.toLowerCase());
      if (!name) throw new Error(`Tabela ${wanted} ne postoji`);
      console.table((await driver.query(FIRST_ROWS[baza](name))).map((row) => ({ ...row })));
      return;
    }
    const likely = [...tables].filter(
      ([name, columns]) =>
        TABLE_HINTS.test(name) || columns.some((column) => /^sto(_|$|l)|table/i.test(column)),
    );
    for (const [name, columns] of likely) {
      const marked = columns.map((c) => (COLUMN_HINTS.test(c) ? `*${c}*` : c));
      console.log(`${name}\n  ${marked.join(', ')}\n`);
    }
    console.log(
      `Prikazano ${likely.length} od ${tables.size} tabela. Zvezdicom su označene kolone koje su verovatno bitne.`,
    );
  } finally {
    await driver.close();
  }
}

try {
  const { izvor } = readSettings();
  if (izvor?.tip !== 'baza') {
    throw new Error('U podešavanjima izvor mora da bude tipa "baza", sa popunjenom vezom');
  }
  const argument = process.argv[2];
  await (argument === '--upit' ? runQuery(izvor) : showTables(izvor, argument));
} catch (error) {
  console.error(errorText(error));
  process.exitCode = 1;
}
