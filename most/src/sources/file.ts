import { readFile, stat } from 'node:fs/promises';
import { hasCode } from '../errors.js';
import type { FileSettings } from '../settings.js';
import { Polling, type Source, type SourceReport, type Tab, toDate } from './source.js';

const DEFAULT_LINE = '^(?<sto>[^;,\\t]+)(?:[;,\\t](?<otvoren>[^;,\\t]*))?';

/**
 * Čita fajl u koji kasa sama upisuje otvorene stolove, jedan po redu. Prazan
 * fajl znači da nema otvorenih stolova, a fajl kog nema je greška.
 */
export class FileSource implements Source {
  readonly #settings: FileSettings;
  readonly #line: RegExp;
  readonly #polling: Polling;

  constructor(settings: FileSettings) {
    this.#settings = settings;
    this.#line = new RegExp(settings.red ?? DEFAULT_LINE, 'u');
    this.#polling = new Polling(() => this.readOnce(), settings.svakihSekundi);
  }

  start(report: SourceReport): void {
    this.#polling.start(report);
  }

  stop(): Promise<void> {
    this.#polling.stop();
    return Promise.resolve();
  }

  async readOnce(): Promise<Tab[]> {
    const { putanja, kodnaStrana, najstarijiMinuta } = this.#settings;
    try {
      if (najstarijiMinuta) {
        const { mtimeMs } = await stat(putanja);
        if (Date.now() - mtimeMs > najstarijiMinuta * 60_000) {
          throw new Error('Kasa odavno nije upisala nov spisak stolova');
        }
      }
      return this.#parse(new TextDecoder(kodnaStrana).decode(await readFile(putanja)));
    } catch (error) {
      throw hasCode(error, 'ENOENT') ? new Error(`Fajl ne postoji: ${putanja}`) : error;
    }
  }

  #parse(text: string): Tab[] {
    const tabs: Tab[] = [];
    let filled = 0;
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      filled += 1;
      const { sto, otvoren, id } = this.#line.exec(line)?.groups ?? {};
      const table = sto?.trim();
      if (!table) continue;
      tabs.push({ id: id?.trim() || `sto-${table}`, table, openedAt: toDate(otvoren?.trim()) });
    }
    // Drugačiji oblik fajla ne sme da izgleda kao prazna sala.
    if (filled > 0 && tabs.length === 0) {
      throw new Error('Nijedan red fajla nema očekivani oblik. Proveri polje „red” u podešavanjima.');
    }
    return tabs;
  }
}
