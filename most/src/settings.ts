import { isRecord } from './storage.js';

export const DATABASE_KINDS = ['sqlite', 'firebird', 'sqlserver', 'mysql', 'postgres'] as const;
export type DatabaseKind = (typeof DATABASE_KINDS)[number];

export interface DatabaseLink {
  server?: string;
  port?: number;
  instanca?: string;
  baza?: string;
  fajl?: string;
  korisnik?: string;
  lozinka?: string;
  kodnaStrana?: string;
}

export interface DatabaseSettings {
  tip: 'baza';
  baza: DatabaseKind;
  veza: DatabaseLink;
  upit: string;
  svakihSekundi: number;
}

export interface FileSettings {
  tip: 'fajl';
  putanja: string;
  /** Izraz sa grupama `sto` i po želji `otvoren` i `id`. */
  red?: string;
  kodnaStrana: string;
  /** Stariji fajl znači da kasa više ne upisuje. */
  najstarijiMinuta?: number;
  svakihSekundi: number;
}

export const PRINT_RULES = ['sto', 'otvara', 'zatvara', 'zanemari'] as const;
export type PrintRule = (typeof PRINT_RULES)[number];

export interface PrinterSettings {
  tip: 'stampac';
  /** Adresa pravog štampača, npr. 192.168.1.50:9100 */
  stampac: string;
  /** Adresa i port na kojima most prima štampu iz kase. */
  adresa: string;
  slusa: number;
  kodnaStrana: string;
  zaboraviPosleMinuta: number;
  pravila: Partial<Record<PrintRule, string>>;
}

export type SourceSettings = DatabaseSettings | FileSettings | PrinterSettings;

export interface Settings {
  /** null: konobar sam dodiruje stolove u prozoru. */
  izvor: SourceSettings | null;
  /** Oznaka stola u kasi -> broj stola u Table Flow-u. */
  stolovi: Record<string, number>;
}

/** Proverava podešavanja pri pokretanju, da greška ne ostane neprimećena. */
export function parseSettings(value: unknown): Settings {
  const settings = new Fields(value, 'podešavanja');
  settings.only('izvor', 'stolovi');
  const izvor = settings.has('izvor') ? parseSource(settings.group('izvor')) : null;
  const names = settings.has('stolovi') ? settings.group('stolovi') : null;
  const stolovi = Object.fromEntries(
    (names?.names() ?? []).map((name) => [name, names!.number(name, 1)]),
  );
  return { izvor, stolovi };
}

function parseSource(source: Fields): SourceSettings | null {
  const tip = source.text('tip');
  switch (tip) {
    case 'rucno':
      return null;
    case 'baza': {
      source.only('tip', 'baza', 'veza', 'upit', 'svakihSekundi');
      const baza = source.text('baza');
      const kind = DATABASE_KINDS.find((k) => k === baza);
      if (!kind) {
        throw new Error(`Nepoznata baza „${baza}”. Podržane su: ${DATABASE_KINDS.join(', ')}`);
      }
      const veza = source.group('veza');
      const texts = ['server', 'instanca', 'baza', 'fajl', 'korisnik', 'lozinka', 'kodnaStrana'];
      veza.only('port', ...texts);
      const link: DatabaseLink = Object.fromEntries(
        texts.filter((name) => veza.has(name)).map((name) => [name, veza.text(name)]),
      );
      return {
        tip,
        baza: kind,
        veza: { ...link, ...(veza.has('port') && { port: veza.number('port', 1) }) },
        upit: source.text('upit'),
        svakihSekundi: source.number('svakihSekundi', 1, 5),
      };
    }
    case 'fajl':
      source.only('tip', 'putanja', 'red', 'kodnaStrana', 'najstarijiMinuta', 'svakihSekundi');
      return {
        tip,
        putanja: source.text('putanja'),
        ...(source.has('red') && { red: source.text('red') }),
        kodnaStrana: source.text('kodnaStrana', 'windows-1250'),
        ...(source.has('najstarijiMinuta') && {
          najstarijiMinuta: source.number('najstarijiMinuta', 1),
        }),
        svakihSekundi: source.number('svakihSekundi', 1, 5),
      };
    case 'stampac': {
      source.only(
        'tip',
        'stampac',
        'adresa',
        'slusa',
        'kodnaStrana',
        'zaboraviPosleMinuta',
        'pravila',
      );
      const rules = source.has('pravila') ? source.group('pravila') : null;
      rules?.only(...PRINT_RULES);
      return {
        tip,
        stampac: source.text('stampac'),
        adresa: source.text('adresa', '127.0.0.1'),
        slusa: source.number('slusa', 1, 9100),
        kodnaStrana: source.text('kodnaStrana', 'cp852'),
        zaboraviPosleMinuta: source.number('zaboraviPosleMinuta', 1, 180),
        pravila: Object.fromEntries((rules?.names() ?? []).map((n) => [n, rules!.text(n)])),
      };
    }
    default:
      throw new Error(`Nepoznat izvor „${tip}”. Podržani su: rucno, fajl, baza, stampac`);
  }
}

class Fields {
  readonly #data: Record<string, unknown>;
  readonly #path: string;

  constructor(value: unknown, path: string) {
    if (!isRecord(value)) throw new Error(`Polje „${path}” mora da bude objekat`);
    this.#data = value;
    this.#path = path;
  }

  names(): string[] {
    return Object.keys(this.#data);
  }

  has(name: string): boolean {
    return this.#data[name] !== undefined;
  }

  /** Greška u kucanju ne sme da prođe kao izostavljeno polje. */
  only(...allowed: string[]): void {
    const extra = this.names().filter((name) => !allowed.includes(name));
    if (extra.length > 0) throw new Error(`Nepoznato polje u „${this.#path}”: ${extra.join(', ')}`);
  }

  group(name: string): Fields {
    return new Fields(this.#data[name], name);
  }

  text(name: string, fallback?: string): string {
    const value = this.#data[name] ?? fallback;
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`Polje „${name}” u „${this.#path}” mora da bude tekst`);
    }
    return value;
  }

  number(name: string, min: number, fallback?: number): number {
    const value = this.#data[name] ?? fallback;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
      throw new Error(`Polje „${name}” u „${this.#path}” mora da bude ceo broj od ${min}`);
    }
    return value;
  }
}
