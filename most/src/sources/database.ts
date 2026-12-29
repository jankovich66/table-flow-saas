import type { DatabaseSettings } from '../settings.js';
import { type Driver, DRIVERS, QUERY_TIMEOUT_MS, type Row } from './drivers.js';
import { Polling, type Source, type SourceReport, type Tab, toDate } from './source.js';

/**
 * Čita otvorene račune iz baze postojeće kase. Samo čita: upit mora da bude
 * SELECT, a nalog u bazi treba da sme samo da čita.
 *
 * Upit vraća kolone `id` (oznaka računa), `sto` i po želji `otvoren`.
 */
export class DatabaseSource implements Source {
  readonly #query: string;
  readonly #driver: Driver;
  readonly #polling: Polling;

  constructor(settings: DatabaseSettings) {
    assertReadOnly(settings.upit);
    this.#query = settings.upit;
    this.#driver = DRIVERS[settings.baza](settings.veza);
    this.#polling = new Polling(() => this.readOnce(), settings.svakihSekundi);
  }

  start(report: SourceReport): void {
    this.#polling.start(report);
  }

  async stop(): Promise<void> {
    this.#polling.stop();
    await this.#driver.close();
  }

  async readOnce(): Promise<Tab[]> {
    const rows = await withTimeout(this.#driver.query(this.#query));
    return rows.map(toTab).filter((tab) => tab.table !== '');
  }
}

function toTab(raw: Row): Tab {
  const { id, sto, otvoren } = lowerKeys(raw);
  if (id === undefined || sto === undefined) {
    throw new Error('Upit mora da vrati kolone id i sto');
  }
  return {
    id: String(id).trim(),
    table: String(sto ?? '').trim(),
    openedAt: toDate(otvoren),
  };
}

/** Firebird vraća velika slova, drugi onako kako piše u upitu. */
export function lowerKeys(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([name, value]) => [name.toLowerCase(), value]));
}

const FORBIDDEN =
  /\b(insert|update|delete|merge|replace|drop|alter|create|truncate|grant|revoke|exec|execute|call|into|set|lock|attach|pragma)\b/i;

export function assertReadOnly(sql: string): void {
  const text = sql
    .replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ')
    .trim()
    .replace(/;\s*$/, '');
  // Tekst u navodnicima može da sadrži bilo šta, na primer status 'DELETE'.
  const code = text.replace(/'(?:[^']|'')*'/g, "''").replace(/"[^"]*"|\[[^\]]*\]/g, 'x');
  if (!/^(select|with)\b/i.test(code) || code.includes(';') || FORBIDDEN.test(code)) {
    throw new Error('Upit sme samo da čita: jedan SELECT, bez izmena podataka');
  }
}

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Baza kase ne odgovara')), QUERY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}
