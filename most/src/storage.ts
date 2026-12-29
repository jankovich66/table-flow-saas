import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hasCode } from './errors.js';

/** Čitalac sam proverava oblik: fajl je mogao da ostane od starije verzije. */
export interface Storage {
  load(name: string): unknown;
  save(name: string, value: unknown): void;
}

/** Mali JSON fajl. Upis ide preko privremenog, pa nestanak struje ne kvari podatke. */
export class FileStorage implements Storage {
  readonly #path: string;
  #data: Record<string, unknown> = {};

  constructor(path: string) {
    this.#path = path;
    mkdirSync(dirname(path), { recursive: true });
    try {
      const saved: unknown = JSON.parse(readFileSync(path, 'utf8'));
      if (isRecord(saved)) this.#data = saved;
    } catch (error) {
      if (!hasCode(error, 'ENOENT') && !(error instanceof SyntaxError)) throw error;
    }
  }

  load(name: string): unknown {
    return this.#data[name] ?? null;
  }

  save(name: string, value: unknown): void {
    this.#data[name] = value;
    const temporary = `${this.#path}.novo`;
    writeFileSync(temporary, JSON.stringify(this.#data), { mode: 0o600 });
    renameSync(temporary, this.#path);
  }
}

export class MemoryStorage implements Storage {
  readonly #data = new Map<string, string>();

  load(name: string): unknown {
    return JSON.parse(this.#data.get(name) ?? 'null');
  }

  save(name: string, value: unknown): void {
    this.#data.set(name, JSON.stringify(value));
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
