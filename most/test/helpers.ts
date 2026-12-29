import { mkdtemp } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Source, SourceReport, Tab } from '../src/sources/source.js';
import type { FloorTable, OpenTable, SyncResult } from '../src/types.js';

export async function until(condition: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('Uslov nije ispunjen na vreme');
    await sleep(10);
  }
}

export const temporaryFolder = (): Promise<string> => mkdtemp(join(tmpdir(), 'most-'));

export const tab = (id: string, table: string, openedAt: Date | null = null): Tab => ({
  id,
  table,
  openedAt,
});

/** Kasa kojom upravlja test. */
export class FakeSource implements Source {
  report: SourceReport | undefined;
  forgotten: string[] = [];
  start(report: SourceReport): void {
    this.report = report;
  }
  stop(): Promise<void> {
    return Promise.resolve();
  }
  forget(table: string): void {
    this.forgotten.push(table);
  }
}

interface SyncBody {
  session: string;
  sequence: number;
  sentAt: string;
  openTables?: OpenTable[];
}

export const KEY = 'tfk_test';

/** Table Flow server sveden na jedan poziv koji most koristi. */
export async function fakeTableFlow(tables: Partial<FloorTable>[] = [{}, {}, {}]) {
  const floor: FloorTable[] = tables.map((table, i) => ({
    tableNumber: i + 1,
    zoneName: 'Bašta',
    capacity: 4,
    status: 'FREE',
    reservedAt: null,
    ...table,
  }));
  const received: SyncBody[] = [];
  const state = { down: false, key: KEY, refuse: null as { status: number; message: string } | null };
  const server = createServer((req, res) => {
    void (async () => {
      if (state.down) return void req.socket.destroy();
      const reply = (status: number, body: object): void => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const body = JSON.parse(await text(req)) as SyncBody;
      if (req.headers.authorization !== `Bearer ${state.key}`) {
        return reply(401, { message: 'Ključ nije ispravan' });
      }
      if (state.refuse) return reply(state.refuse.status, { message: state.refuse.message });
      received.push(body);
      const open = body.openTables;
      if (open) {
        for (const table of floor) {
          const isOpen = open.some((o) => o.tableNumber === table.tableNumber);
          if (isOpen) table.status = 'OCCUPIED';
          else if (table.status === 'OCCUPIED') table.status = 'FREE';
        }
      }
      const result: SyncResult = {
        serverTime: new Date().toISOString(),
        applied: true,
        restaurantName: 'Kafeterija Test',
        unknownTables: [],
        tables: floor,
      };
      reply(200, result);
    })();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    floor,
    received,
    state,
    /** Brojevi stolova iz poslednjeg primljenog spiska. */
    last: () => received.at(-1)?.openTables?.map((t) => t.tableNumber),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

async function text(req: IncomingMessage): Promise<string> {
  let raw = '';
  for await (const chunk of req) raw += String(chunk);
  return raw;
}
