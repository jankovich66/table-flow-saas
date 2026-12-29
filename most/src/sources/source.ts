/** Jedan otvoren račun u postojećoj kasi. */
export interface Tab {
  id: string;
  /** Oznaka stola tačno kako piše u kasi, npr. „5” ili „Bašta 3”. */
  table: string;
  openedAt: Date | null;
}

export interface SourceReport {
  /** Uvek ceo spisak otvorenih računa. */
  onTabs(tabs: Tab[]): void;
  /** Stanje se ne zna; most tada ne oslobađa stolove. */
  onError(error: Error): void;
  /** Poruka konobaru koja ne prekida čitanje. */
  onNotice(text: string): void;
}

/** Način na koji most saznaje šta je otvoreno u kasi. */
export interface Source {
  start(report: SourceReport): void;
  stop(): Promise<void>;
  /** Konobar javlja da je sto prazan, za izvore koji zatvaranje ne vide. */
  forget?(table: string): void;
}

/**
 * Ponavlja čitanje celog spiska. Zauzet sto se javlja odmah, a oslobođen tek
 * kada ga dva uzastopna čitanja nemaju: jedno čitanje usred upisa kase ne sme
 * da oslobodi sto za kojim sede gosti.
 */
export class Polling {
  readonly #read: () => Promise<Tab[]>;
  readonly #everyMs: number;
  #timer: NodeJS.Timeout | undefined;
  #running = false;
  #last: Tab[] = [];

  constructor(read: () => Promise<Tab[]>, everySeconds: number) {
    this.#read = read;
    this.#everyMs = everySeconds * 1000;
  }

  start(report: SourceReport): void {
    this.#running = true;
    void this.#loop(report);
  }

  stop(): void {
    this.#running = false;
    clearTimeout(this.#timer);
  }

  async #loop(report: SourceReport): Promise<void> {
    try {
      const tabs = await this.#read();
      if (this.#running) report.onTabs(this.#confirm(tabs));
    } catch (error) {
      if (this.#running) {
        report.onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
    if (this.#running) {
      this.#timer = setTimeout(() => void this.#loop(report), this.#everyMs);
    }
  }

  #confirm(tabs: Tab[]): Tab[] {
    const ids = new Set(tabs.map((tab) => tab.id));
    const missing = this.#last.filter((tab) => !ids.has(tab.id));
    this.#last = tabs;
    return [...tabs, ...missing];
  }
}

/** Tekst bez vremenske zone je lokalno vreme računara na kom kasa radi. */
export function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(String(value).trim().replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}
