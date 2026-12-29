import { EventEmitter } from 'node:events';
import { isSyncResult, OfflineError, TableFlowClient } from './client.js';
import { errorText, UserError } from './errors.js';
import type { Source, Tab } from './sources/source.js';
import { isRecord, type Storage } from './storage.js';
import type { FloorTable, OpenTable, Overview, SyncResult, TableState, TableView } from './types.js';

/** Dodir greškom: „Vrati” u ovom roku, kao da sto nije ni oslobođen. */
const UNDO_MS = 5_000;
/** Kratak prekid čitanja kase ne sme da zadrži ono što konobar označi ručno. */
const TRUST_TABS_MS = 10 * 60_000;
/** Isto kao na serveru: sto se otvara i malo pre početka rezervacije. */
const EARLY_MS = 15 * 60_000;

export interface MostOptions {
  storage: Storage;
  /** null: konobar sam vodi stolove u prozoru. */
  source: Source | null;
  /** Oznaka stola u kasi -> broj stola u Table Flow-u. */
  tableNumbers?: Record<string, number>;
  client?: { fetch?: typeof fetch; heartbeatMs?: number; minGapMs?: number };
  undoMs?: number;
  trustTabsMs?: number;
}

interface Link {
  baseUrl: string;
  key: string;
}

interface OpenState {
  openedAt: Date | null;
  manual: boolean;
}

/**
 * Povezuje kasu koja ne zna za Table Flow. Spaja stolove pročitane iz kase sa
 * onima koje je konobar označio u prozoru i sve zajedno javlja serveru.
 */
export class Most extends EventEmitter<{ change: []; notice: [string] }> {
  readonly #storage: Storage;
  readonly #source: Source | null;
  readonly #tableNumbers: Map<string, number>;
  readonly #options: MostOptions;
  #client: TableFlowClient | null = null;
  #link: Link | null;
  #floor: SyncResult | null;
  /** Stolovi iz poslednjeg primljenog spiska; server ih drži zbog nas. */
  #reported = new Set<number>();
  /** Računi iz kase; null dok nijednom nisu pročitani. */
  #tabs: Tab[] | null = null;
  #tabsReadAt = 0;
  #sourceError: string | null = null;
  readonly #manual: Map<number, Date>;
  /** Upravo oslobođeni, još u roku za „Vrati”. */
  readonly #releasing = new Map<number, { openedAt: Date; timer: NodeJS.Timeout }>();
  /** Računi iz kase za koje je konobar rekao da za stolom nema nikoga. */
  readonly #dismissed: Set<string>;

  constructor(options: MostOptions) {
    super();
    const { storage, source, tableNumbers = {} } = options;
    this.#options = options;
    this.#storage = storage;
    this.#source = source;
    this.#tableNumbers = new Map(Object.entries(tableNumbers));
    const floor = storage.load('floor');
    this.#floor = isSyncResult(floor) ? floor : null;
    this.#link = savedLink(storage.load('link'));
    this.#manual = savedManual(storage.load('manual'));
    const dismissed = storage.load('dismissed');
    this.#dismissed = new Set(Array.isArray(dismissed) ? dismissed.map(String) : []);
  }

  start(): void {
    this.#connect();
    this.#source?.start({
      onTabs: (tabs) => this.#receive(tabs),
      onError: (error) => {
        this.#sourceError = errorText(error);
        this.emit('change');
      },
      onNotice: (text) => this.emit('notice', text),
    });
  }

  async stop(): Promise<void> {
    this.#client?.stop();
    this.#releasing.forEach(({ timer }) => clearTimeout(timer));
    await this.#source?.stop();
  }

  // --- stanje za prozor ---------------------------------------------------

  overview(now = Date.now()): Overview {
    const open = this.#openStates();
    return {
      restaurantName: this.#floor?.restaurantName ?? null,
      link: {
        status: this.#client?.status ?? 'none',
        message: this.#client?.message ?? null,
        lastSyncAt: this.#client?.lastSyncAt?.toISOString() ?? null,
        baseUrl: this.#link?.baseUrl ?? '',
        keyHint: this.#link?.key.slice(-4) ?? null,
      },
      source: { automatic: this.#source !== null, error: this.#sourceError },
      unknownTables: this.#unknownTables(),
      tables: (this.#floor?.tables ?? []).map((table) =>
        this.#view(table, open.get(table.tableNumber), now),
      ),
    };
  }

  // --- radnje konobara ----------------------------------------------------

  /** Gosti su seli, a kasa to još ne zna ili ne može da javi. */
  occupy(number: number): void {
    this.#assertExists(number);
    const undone = this.#releasing.get(number);
    if (undone) {
      clearTimeout(undone.timer);
      this.#releasing.delete(number);
    } else if (this.#openStates().has(number)) {
      throw new UserError(`Sto ${number} je već zauzet`);
    }
    this.#manual.set(number, undone?.openedAt ?? new Date());
    this.#changed();
  }

  /** Za stolom nema nikoga, bez obzira na to šta kaže kasa. */
  release(number: number): void {
    this.#assertExists(number);
    const openedAt = this.#manual.get(number);
    const tabs = this.#activeTabs().filter((tab) => this.#numberOf(tab.table) === number);
    if (!openedAt && tabs.length === 0) throw new UserError(`Sto ${number} je već slobodan`);
    this.#manual.delete(number);
    for (const tab of tabs) {
      this.#dismissed.add(tab.id);
      this.#source?.forget?.(tab.table);
    }
    if (openedAt && tabs.length === 0) {
      const timer = setTimeout(() => {
        this.#releasing.delete(number);
        this.#client?.touch();
      }, this.#options.undoMs ?? UNDO_MS);
      this.#releasing.set(number, { openedAt, timer });
    }
    this.#changed();
  }

  // --- povezivanje --------------------------------------------------------

  /** Prazan ključ ostavlja stari, ali samo za istu adresu. */
  async link(address: string, key: string): Promise<void> {
    const baseUrl = parseAddress(address);
    const saved = this.#link?.baseUrl === baseUrl ? this.#link.key : '';
    const link = { baseUrl, key: key.trim() || saved };
    if (!link.key) throw new UserError('Upiši ključ iz podešavanja u Table Flow-u');
    let floor: SyncResult;
    try {
      floor = await this.#newClient(link).check();
    } catch (error) {
      throw new UserError(
        error instanceof OfflineError
          ? 'Table Flow se ne javlja na toj adresi. Proveri adresu i internet, pa pokušaj ponovo za minut.'
          : errorText(error),
      );
    }
    this.#link = link;
    this.#storage.save('link', link);
    this.#reported.clear();
    this.#saveFloor(floor);
    // Stolovi drugog lokala ne prelaze u ovaj.
    const numbers = new Set(floor.tables.map((table) => table.tableNumber));
    for (const number of this.#manual.keys()) {
      if (!numbers.has(number)) this.#manual.delete(number);
    }
    this.#connect();
    this.#changed();
  }

  unlink(): void {
    this.#client?.stop();
    this.#client = null;
    this.#link = null;
    this.#storage.save('link', null);
    this.emit('change');
  }

  // --- unutrašnje ---------------------------------------------------------

  #connect(): void {
    this.#client?.stop();
    this.#client = this.#link && this.#newClient(this.#link);
    this.#client?.start();
  }

  #newClient(link: Link): TableFlowClient {
    return new TableFlowClient({
      ...link,
      ...this.#options.client,
      openTables: () => this.#openTables(),
      onResult: (result, sent) => {
        if (sent && result.applied) {
          this.#reported = new Set(sent.map((table) => table.tableNumber));
        }
        this.#saveFloor(result);
        this.emit('change');
      },
      onStatus: () => this.emit('change'),
    });
  }

  #saveFloor(floor: SyncResult): void {
    // Vreme servera se menja uvek; na disk ide samo stvarna promena sale.
    const changed = JSON.stringify(floor.tables) !== JSON.stringify(this.#floor?.tables);
    this.#floor = floor;
    if (changed) this.#storage.save('floor', floor);
  }

  #receive(tabs: Tab[]): void {
    const before = JSON.stringify(this.#tabs);
    const failed = this.#sourceError !== null;
    this.#tabs = tabs;
    this.#tabsReadAt = Date.now();
    this.#sourceError = null;
    const ids = new Set(tabs.map((tab) => tab.id));
    for (const id of this.#dismissed) {
      if (!ids.has(id)) this.#dismissed.delete(id);
    }
    // Kasa je preuzela sto koji je konobar pre toga zauzeo ručno.
    for (const tab of this.#activeTabs()) {
      const number = this.#numberOf(tab.table);
      if (number !== undefined) this.#manual.delete(number);
    }
    if (failed || before !== JSON.stringify(tabs)) this.#changed();
  }

  /** Spisak za server, ili null kada most ne zna šta je u kasi. */
  #openTables(): OpenTable[] | null {
    if (this.#source) {
      const age = Date.now() - this.#tabsReadAt;
      const stale = this.#sourceError !== null && age > (this.#options.trustTabsMs ?? TRUST_TABS_MS);
      if (this.#tabs === null || stale) return null;
    }
    const open = this.#openStates();
    for (const [number, { openedAt }] of this.#releasing) {
      if (!open.has(number)) open.set(number, { openedAt, manual: true });
    }
    return [...open].map(([tableNumber, { openedAt }]) => ({
      tableNumber,
      ...(openedAt && { openedAt: openedAt.toISOString() }),
    }));
  }

  #activeTabs(): Tab[] {
    return (this.#tabs ?? []).filter((tab) => !this.#dismissed.has(tab.id));
  }

  /** Više računa na istom stolu: gosti sede od prvog. */
  #openStates(): Map<number, OpenState> {
    const open = new Map<number, OpenState>();
    for (const tab of this.#activeTabs()) {
      const number = this.#numberOf(tab.table);
      if (number === undefined) continue;
      const known = open.get(number)?.openedAt;
      const openedAt = known && (!tab.openedAt || known < tab.openedAt) ? known : tab.openedAt;
      open.set(number, { openedAt, manual: false });
    }
    for (const [number, openedAt] of this.#manual) {
      if (!open.has(number)) open.set(number, { openedAt, manual: true });
    }
    return open;
  }

  #numberOf(name: string): number | undefined {
    return this.#tableNumbers.get(name) ?? (/^\d{1,6}$/.test(name) ? Number(name) : undefined);
  }

  #unknownTables(): string[] {
    if (!this.#floor) return [];
    const numbers = new Set(this.#floor.tables.map((table) => table.tableNumber));
    const unknown = this.#activeTabs()
      .map((tab) => tab.table)
      .filter((name) => !numbers.has(this.#numberOf(name) ?? -1));
    return [...new Set(unknown)];
  }

  #view(table: FloorTable, open: OpenState | undefined, now: number): TableView {
    const { tableNumber: number, reservedAt } = table;
    const start = reservedAt ? Date.parse(reservedAt) : null;
    const openedAt = open?.openedAt ?? null;
    return {
      number,
      zone: table.zoneName,
      capacity: table.capacity,
      state: open ? 'open' : this.#stateOf(table),
      openedAt: openedAt?.toISOString() ?? null,
      manual: open?.manual ?? false,
      reservedAt,
      late:
        start !== null &&
        openedAt !== null &&
        now >= start - EARLY_MS &&
        openedAt.getTime() < start - EARLY_MS,
    };
  }

  #stateOf({ tableNumber, status, reservedAt }: FloorTable): TableState {
    switch (status) {
      case 'OCCUPIED':
        // Server ga drži zbog našeg spiska, a ovde je već oslobođen.
        if (this.#reported.has(tableNumber)) return reservedNow(reservedAt) ? 'reserved' : 'free';
        return 'panel';
      case 'RESERVED':
        return 'reserved';
      case 'HELD':
        return 'held';
      case 'FREE':
        return 'free';
    }
  }

  #assertExists(number: number): void {
    if (!this.#floor?.tables.some((table) => table.tableNumber === number)) {
      throw new UserError(`Sto ${number} ne postoji`);
    }
  }

  #changed(): void {
    this.#storage.save(
      'manual',
      [...this.#manual].map(([number, openedAt]) => [number, openedAt.toISOString()]),
    );
    this.#storage.save('dismissed', [...this.#dismissed]);
    this.emit('change');
    this.#client?.touch();
  }
}

function reservedNow(reservedAt: string | null): boolean {
  return reservedAt !== null && Date.parse(reservedAt) - EARLY_MS <= Date.now();
}

/** Ključ sme preko interneta samo šifrovano; http je za probu na istom računaru. */
export function parseAddress(address: string): string {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw new UserError('Adresa nije ispravna. Primer: https://api.primer.rs');
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new UserError('Adresa mora da počne sa https://');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function savedLink(value: unknown): Link | null {
  return isRecord(value) && typeof value.baseUrl === 'string' && typeof value.key === 'string'
    ? { baseUrl: value.baseUrl, key: value.key }
    : null;
}

function savedManual(value: unknown): Map<number, Date> {
  const manual = new Map<number, Date>();
  for (const entry of Array.isArray(value) ? (value as unknown[]) : []) {
    if (!Array.isArray(entry)) continue;
    const [number, time] = entry as unknown[];
    const openedAt = new Date(String(time));
    if (typeof number === 'number' && !Number.isNaN(openedAt.getTime())) {
      manual.set(number, openedAt);
    }
  }
  return manual;
}
