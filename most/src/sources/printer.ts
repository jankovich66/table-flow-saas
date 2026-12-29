import { randomUUID } from 'node:crypto';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { PRINT_RULES, type PrinterSettings, type PrintRule } from '../settings.js';
import { isRecord, type Storage } from '../storage.js';
import { cutPosition, readSlip } from './escpos.js';
import { type Source, type SourceReport, type Tab, toDate } from './source.js';

/** Papir bez sečenja: posle ovoliko tišine nalog se smatra celim. */
const IDLE_MS = 1_500;
const MAX_JOB_BYTES = 512 * 1024;
const SWEEP_MS = 30_000;
const STORAGE_NAME = 'stampac';

const DEFAULT_RULES: Record<PrintRule, string> = {
  // Cela reč „sto” i oznaka od najviše tri cifre: ne „Prosto 5”, ni „Sto 100 din”.
  sto: '(?<![^\\W\\d])(?:sto|stol|table|сто)(?![^\\W\\d])\\s*(?:br\\.?|broj|бр\\.?|број|№|#)?\\s*:?\\s*([a-z]{0,2}\\d{1,3}[a-z]?)\\b(?!\\s*(?:din|rsd|kom|x\\b|[.,]\\d))',
  otvara: 'nalog|porud[žz]bina|[šs]ank',
  zatvara: 'fiskalni ra[čc]un|promet prodaja',
  zanemari: 'predra[čc]un|storno|presek|dnevni izve[šs]taj',
};

interface PrintedTab extends Tab {
  openedAt: Date;
  /** Poslednji nalog za taj sto. */
  lastAt: Date;
}

/**
 * Stoji između kase i mrežnog štampača: sve odmah prosleđuje štampaču, a usput
 * čita za koji sto je nalog. Za kase čija baza ne može da se čita.
 *
 * Zna kada je sto otvoren, a zatvaranje samo ako na računu piše broj stola. Zato
 * stari sto zaboravlja sam, a konobar može da ga oslobodi i u prozoru mosta.
 */
export class PrinterSource implements Source {
  readonly #settings: PrinterSettings;
  readonly #rules: Record<PrintRule, RegExp>;
  readonly #storage: Storage;
  readonly #tabs: Map<string, PrintedTab>;
  readonly #sockets = new Set<Socket>();
  #server: Server | undefined;
  #sweep: NodeJS.Timeout | undefined;
  #report: SourceReport | undefined;

  constructor(settings: PrinterSettings, storage: Storage) {
    this.#settings = settings;
    this.#storage = storage;
    const [sto, otvara, zatvara, zanemari] = PRINT_RULES.map(
      (rule) => new RegExp(settings.pravila[rule] ?? DEFAULT_RULES[rule], 'iu'),
    ) as [RegExp, RegExp, RegExp, RegExp];
    this.#rules = { sto, otvara, zatvara, zanemari };
    this.#tabs = new Map(savedTabs(storage.load(STORAGE_NAME)).map((tab) => [tab.table, tab]));
  }

  start(report: SourceReport): void {
    this.#report = report;
    this.#server = createServer((till) => this.#relay(till));
    this.#server.on('error', (error) =>
      report.onError(new Error(`Most ne može da primi štampu: ${error.message}`)),
    );
    this.#server.listen(this.#settings.slusa, this.#settings.adresa, () => this.#publish());
    this.#sweep = setInterval(() => this.#publish(), SWEEP_MS);
  }

  /** Port na kom prima štampu; poznat tek posle pokretanja. */
  get port(): number | undefined {
    const address = this.#server?.address();
    return typeof address === 'object' ? address?.port : undefined;
  }

  async stop(): Promise<void> {
    clearInterval(this.#sweep);
    this.#sockets.forEach((socket) => socket.destroy());
    const server = this.#server;
    if (server?.listening) await new Promise<void>((done) => server.close(() => done()));
  }

  forget(table: string): void {
    if (this.#tabs.delete(table)) this.#publish();
  }

  /** Oznaka stola sa papira, ili undefined ako je nema. */
  tableOn(text: string): string | undefined {
    return this.#rules.sto.exec(text)?.[1]?.trim();
  }

  /** Štampa ne sme da zavisi od čitanja: bajtovi idu štampaču čim stignu. */
  #relay(till: Socket): void {
    const [host, port = '9100'] = this.#settings.stampac.split(':');
    const printer = connect({ host, port: Number(port) });
    this.#sockets.add(till).add(printer);
    printer.on('close', () => this.#sockets.delete(printer));
    let job = Buffer.alloc(0);
    let idle: NodeJS.Timeout | undefined;
    const finish = (): void => {
      clearTimeout(idle);
      if (job.length > 0) this.#read(job);
      job = Buffer.alloc(0);
    };
    till.on('data', (chunk) => {
      if (job.length < MAX_JOB_BYTES) job = Buffer.concat([job, chunk]);
      for (let end = cutPosition(job); end !== -1; end = cutPosition(job)) {
        this.#read(job.subarray(0, end));
        job = job.subarray(end);
      }
      clearTimeout(idle);
      idle = setTimeout(finish, IDLE_MS);
    });
    till.on('end', finish);
    till.pipe(printer);
    printer.pipe(till);
    printer.on('error', (error) => {
      this.#report?.onNotice(`Štampač ne odgovara: ${error.message}`);
      // Kasa mora da dobije grešku, kao da je sama zvala štampač.
      till.destroy();
    });
    till.on('error', () => printer.destroy());
    till.on('close', () => {
      this.#sockets.delete(till);
      finish();
    });
  }

  /** Greška u čitanju ne sme da stigne do štampe. */
  #read(data: Buffer): void {
    try {
      this.#readSlip(data);
    } catch (error) {
      this.#report?.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  #readSlip(data: Buffer): void {
    const { text, image } = readSlip(data, this.#settings.kodnaStrana);
    if (!text) {
      if (image) {
        throw new Error('Kasa šalje račun kao sliku, pa broj stola ne može da se pročita sa štampe');
      }
      return;
    }
    const { otvara, zatvara, zanemari } = this.#rules;
    if (zanemari.test(text)) return;
    const table = this.tableOn(text);
    const now = new Date();
    if (zatvara.test(text)) {
      if (table) this.#tabs.delete(table);
      else if (this.#tabs.size > 0) {
        this.#report?.onNotice(
          'Naplaćen je račun bez broja stola. Oslobodi sto ovde ako su gosti otišli.',
        );
      }
    } else if (table && otvara.test(text)) {
      const tab = this.#tabs.get(table) ?? { id: randomUUID(), table, openedAt: now };
      this.#tabs.set(table, { ...tab, lastAt: now });
    }
    this.#publish();
  }

  #publish(): void {
    const limit = Date.now() - this.#settings.zaboraviPosleMinuta * 60_000;
    for (const [table, { lastAt }] of this.#tabs) {
      if (lastAt.getTime() < limit) this.#tabs.delete(table);
    }
    const tabs = [...this.#tabs.values()];
    this.#storage.save(STORAGE_NAME, tabs);
    this.#report?.onTabs(tabs.map(({ id, table, openedAt }) => ({ id, table, openedAt })));
  }
}

function savedTabs(value: unknown): PrintedTab[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((tab: unknown) => {
    if (!isRecord(tab)) return [];
    const { id, table } = tab;
    const openedAt = toDate(tab.openedAt);
    const lastAt = toDate(tab.lastAt);
    return typeof id === 'string' && typeof table === 'string' && openedAt && lastAt
      ? [{ id, table, openedAt, lastAt }]
      : [];
  });
}
