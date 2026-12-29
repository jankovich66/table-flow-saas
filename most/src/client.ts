import { randomUUID } from 'node:crypto';
import { isRecord } from './storage.js';
import type { LinkStatus, OpenTable, SyncResult } from './types.js';

const TIMEOUT_MS = 15_000;
/** Server na besplatnom hostingu se budi i do minut. */
const WAKE_UP_TIMEOUT_MS = 75_000;
const HEARTBEAT_MS = 60_000;
/** Server prima 60 poziva u minutu; nekoliko brzih dodira ide zajedno. */
const MIN_GAP_MS = 1_200;
const FIRST_RETRY_MS = 2_000;

/** Server je odgovorio i odbio zahtev. */
export class RefusedError extends Error {
  override name = 'RefusedError';
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Zahtev nije stigao do Table Flow-a ili odgovor nije stigao nazad. */
export class OfflineError extends Error {
  override name = 'OfflineError';
}

export interface ClientOptions {
  baseUrl: string;
  key: string;
  /** Svi otvoreni stolovi, ili null kada se stanje kase ne zna. */
  openTables: () => OpenTable[] | null;
  onResult: (result: SyncResult, sent: OpenTable[] | null) => void;
  onStatus: () => void;
  fetch?: typeof fetch;
  heartbeatMs?: number;
  minGapMs?: number;
}

/**
 * Javlja Table Flow-u koji su stolovi otvoreni: odmah posle promene i na svaki
 * minut. Uvek šalje celo sadašnje stanje, pa se posle prekida ništa ne slaže u red.
 */
export class TableFlowClient {
  readonly #options: ClientOptions;
  readonly #session = randomUUID();
  readonly #aborted = new AbortController();
  #sequence = 0;
  #running = false;
  #sending = false;
  #changed = false;
  #failures = 0;
  #lastSentAt = 0;
  #timer: NodeJS.Timeout | undefined;

  status: Exclude<LinkStatus, 'none'> = 'connecting';
  message: string | null = null;
  lastSyncAt: Date | null = null;

  constructor(options: ClientOptions) {
    this.#options = options;
  }

  start(): void {
    this.#running = true;
    this.touch();
  }

  stop(): void {
    this.#running = false;
    clearTimeout(this.#timer);
    this.#aborted.abort();
  }

  /** Stolovi su se promenili. */
  touch(): void {
    this.#changed = true;
    if (this.#running && !this.#sending) this.#schedule(this.#gap());
  }

  /** Proverava adresu i ključ, bez ijedne promene u lokalu. */
  check(): Promise<SyncResult> {
    return this.#send(null, WAKE_UP_TIMEOUT_MS);
  }

  #gap(): number {
    const gap = this.#options.minGapMs ?? MIN_GAP_MS;
    return Math.max(0, this.#lastSentAt + gap - Date.now());
  }

  #schedule(delay: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#run(), delay);
  }

  async #run(): Promise<void> {
    this.#sending = true;
    this.#changed = false;
    this.#lastSentAt = Date.now();
    try {
      const sent = this.#options.openTables();
      const result = await this.#send(
        sent,
        this.status === 'online' ? TIMEOUT_MS : WAKE_UP_TIMEOUT_MS,
      );
      if (!this.#running) return;
      this.#failures = 0;
      this.#set('online', null);
      if (sent) this.lastSyncAt = new Date();
      this.#options.onResult(result, sent);
    } catch (error) {
      if (!this.#running) return;
      this.#failures += 1;
      if (!(error instanceof RefusedError)) {
        this.#set('offline', null);
      } else if (error.status === 401) {
        // Ponavljanje ne pomaže dok vlasnik ne upiše nov ključ.
        this.#running = false;
        this.#set('unauthorized', error.message);
      } else {
        this.#set('refused', error.message);
      }
    } finally {
      this.#sending = false;
      if (this.#running) this.#schedule(this.#nextDelay());
    }
  }

  #nextDelay(): number {
    if (this.#changed) return this.#gap();
    const heartbeat = this.#options.heartbeatMs ?? HEARTBEAT_MS;
    if (this.#failures === 0) return heartbeat;
    // Slučajan deo: kada se server vrati, ne javljaju se svi u istom trenutku.
    const retry = FIRST_RETRY_MS * 2 ** Math.min(this.#failures - 1, 10);
    return Math.min(retry, heartbeat) * (0.75 + Math.random() / 2);
  }

  #set(status: Exclude<LinkStatus, 'none'>, message: string | null): void {
    if (this.status === status && this.message === message) return;
    this.status = status;
    this.message = message;
    this.#options.onStatus();
  }

  async #send(openTables: OpenTable[] | null, timeoutMs: number): Promise<SyncResult> {
    const { baseUrl, key, fetch: request = fetch } = this.#options;
    let status: number;
    let body: unknown;
    try {
      const response = await request(`${baseUrl}/pos-integration/sync`, {
        method: 'POST',
        // Ključ ide samo na adresu koju je vlasnik upisao.
        redirect: 'error',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.#session,
          sequence: ++this.#sequence,
          sentAt: new Date().toISOString(),
          ...(openTables && { openTables }),
        }),
        signal: AbortSignal.any([this.#aborted.signal, AbortSignal.timeout(timeoutMs)]),
      });
      status = response.status;
      body = await response.json();
    } catch (error) {
      throw new OfflineError('Table Flow se ne javlja', { cause: error });
    }
    if (status >= 400 && status < 500 && isRecord(body) && 'message' in body) {
      const { message } = body;
      throw new RefusedError(Array.isArray(message) ? message.join('. ') : String(message), status);
    }
    if (status !== 200 || !isSyncResult(body)) {
      throw new OfflineError(`Neočekivan odgovor (${status})`);
    }
    return body;
  }
}

export function isSyncResult(value: unknown): value is SyncResult {
  return (
    isRecord(value) &&
    typeof value.restaurantName === 'string' &&
    Array.isArray(value.unknownTables) &&
    Array.isArray(value.tables) &&
    value.tables.every((table) => isRecord(table) && typeof table.tableNumber === 'number')
  );
}
