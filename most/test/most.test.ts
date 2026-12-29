import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Most, type MostOptions, parseAddress } from '../src/most.js';
import { FileStorage, MemoryStorage } from '../src/storage.js';
import type { FloorTable, TableView } from '../src/types.js';
import { createWindowServer } from '../src/window-server.js';
import { FakeSource, fakeTableFlow, KEY, tab, temporaryFolder, until } from './helpers.js';

const CLIENT = { minGapMs: 0, heartbeatMs: 40 };

async function setup(
  t: TestContext,
  options: Partial<MostOptions> = {},
  tables?: Partial<FloorTable>[],
) {
  const cloud = await fakeTableFlow(tables);
  const most = new Most({
    storage: new MemoryStorage(),
    source: null,
    client: CLIENT,
    undoMs: 60,
    ...options,
  });
  t.after(async () => {
    await most.stop();
    cloud.close();
  });
  most.start();
  const view = (number: number): TableView => {
    const found = most.overview().tables.find((table) => table.number === number);
    assert.ok(found);
    return found;
  };
  return { cloud, most, view };
}

test('jedan dodir zauzima sto, drugi ga oslobađa posle roka za „Vrati”', async (t) => {
  const { cloud, most, view } = await setup(t);
  await most.link(cloud.baseUrl, KEY);
  assert.equal(most.overview().restaurantName, 'Kafeterija Test');
  most.occupy(2);
  assert.equal(view(2).state, 'open');
  assert.equal(view(2).manual, true);
  await until(() => cloud.last()?.includes(2) === true);
  assert.throws(() => most.occupy(2), /već zauzet/);

  most.release(2);
  assert.equal(view(2).state, 'free');
  // Dok traje rok za „Vrati”, gosti na sajtu sto još vide kao zauzet.
  most.occupy(2);
  await sleep(120);
  const lists = cloud.received.flatMap((r) => (r.openTables ? [r.openTables] : []));
  const since = lists.slice(lists.findIndex((list) => list.length > 0));
  assert.ok(since.every((list) => list.some((open) => open.tableNumber === 2)));
  most.release(2);
  await until(() => cloud.last()?.length === 0);
  assert.throws(() => most.release(2), /već slobodan/);
  assert.throws(() => most.occupy(99), /ne postoji/);
});

test('posle prekida šalje samo najnovije stanje, a brojevi poruka rastu', async (t) => {
  const { cloud, most } = await setup(t);
  await most.link(cloud.baseUrl, KEY);
  await until(() => most.overview().link.status === 'online');
  cloud.state.down = true;
  most.occupy(1);
  most.occupy(2);
  await until(() => most.overview().link.status === 'offline');
  most.release(1);
  most.occupy(3);
  await sleep(80);
  const before = cloud.received.length;
  cloud.state.down = false;
  await until(() => cloud.received.length > before);
  assert.deepEqual(cloud.received[before]?.openTables?.map((o) => o.tableNumber), [2, 3]);
  await until(() => most.overview().link.status === 'online');
  const sequences = cloud.received.slice(1).map((r) => r.sequence);
  assert.deepEqual(sequences, [...sequences].sort((a, b) => a - b));
  assert.equal(new Set(sequences).size, sequences.length);
});

test('zauzeti stolovi i veza preživljavaju gašenje računara', async (t) => {
  const path = join(await temporaryFolder(), 'podaci', 'most.json');
  const { cloud, most } = await setup(t, { storage: new FileStorage(path) });
  await most.link(cloud.baseUrl, KEY);
  most.occupy(3);
  const { openedAt } = most.overview().tables[2]!;
  await most.stop();

  cloud.state.down = true;
  const next = new Most({ storage: new FileStorage(path), source: null, client: CLIENT });
  t.after(() => next.stop());
  next.start();
  // I bez interneta se vidi sala sa zapamćenim stolovima.
  assert.equal(next.overview().tables[2]?.openedAt, openedAt);
  cloud.state.down = false;
  await until(() => cloud.last()?.includes(3) === true);
  assert.ok((await readFile(path, 'utf8')).includes(KEY));
});

test('kasa preuzima ručno zauzet sto, a zatvoren račun ga oslobađa', async (t) => {
  const source = new FakeSource();
  const { cloud, most, view } = await setup(t, { source, tableNumbers: { 'Bašta 3': 3 } });
  await most.link(cloud.baseUrl, KEY);
  // Dok kasa nije pročitana, most ne tvrdi da je sala prazna.
  await until(() => cloud.received.length > 2);
  assert.ok(cloud.received.every((r) => r.openTables === undefined));

  most.occupy(3);
  const early = new Date(Date.now() - 60_000);
  source.report?.onTabs([tab('a', 'Bašta 3'), tab('b', 'Bašta 3', early), tab('c', 'Šank 9')]);
  assert.equal(view(3).manual, false);
  assert.equal(view(3).openedAt, early.toISOString());
  assert.deepEqual(most.overview().unknownTables, ['Šank 9']);
  await until(() => cloud.last()?.includes(3) === true);
  assert.deepEqual(cloud.last(), [3]);
  source.report?.onTabs([]);
  await until(() => cloud.last()?.length === 0);
});

test('zaboravljen račun se ne vraća na mapu dok je isti', async (t) => {
  const source = new FakeSource();
  const { cloud, most, view } = await setup(t, { source });
  await most.link(cloud.baseUrl, KEY);
  source.report?.onTabs([tab('a', '1')]);
  most.release(1);
  assert.deepEqual(source.forgotten, ['1']);
  source.report?.onTabs([tab('a', '1')]);
  assert.equal(view(1).state, 'free');
  source.report?.onTabs([tab('b', '1')]);
  assert.equal(view(1).state, 'open');
});

test('kad čitanje kase ne radi, stolovi se ne oslobađaju', async (t) => {
  const source = new FakeSource();
  const { cloud, most } = await setup(t, { source, trustTabsMs: 150 });
  await most.link(cloud.baseUrl, KEY);
  source.report?.onTabs([tab('a', '1')]);
  await until(() => cloud.last()?.includes(1) === true);
  source.report?.onError(new Error('Baza kase ne odgovara'));
  // Ručno označen sto i dalje stiže na mapu.
  most.occupy(2);
  await until(() => cloud.last()?.length === 2);
  assert.match(most.overview().source.error ?? '', /ne odgovara/);
  await sleep(200);
  const before = cloud.received.length;
  await until(() => cloud.received.length > before + 1);
  assert.equal(cloud.received.at(-1)?.openTables, undefined);
  assert.equal(cloud.floor[0]?.status, 'OCCUPIED');
});

test('upozorava kada gosti sede, a rezervacija samo što nije', async (t) => {
  const now = Date.now();
  const at = (minutes: number): string => new Date(now + minutes * 60_000).toISOString();
  const { cloud, most, view } = await setup(t, {}, [
    { reservedAt: at(60) },
    { status: 'RESERVED', reservedAt: at(10) },
    { status: 'OCCUPIED' },
  ]);
  await most.link(cloud.baseUrl, KEY);
  assert.equal(view(2).state, 'reserved');
  assert.equal(view(3).state, 'panel');
  most.occupy(1);
  most.occupy(2);
  const later = (minutes: number): boolean[] =>
    most.overview(now + minutes * 60_000).tables.map((table) => table.late);
  assert.deepEqual(later(30), [false, false, false]);
  // Sto 2 je otvoren u vreme svoje rezervacije: to je gost koji je stigao.
  assert.deepEqual(later(46), [true, false, false]);
});

test('poništen ključ zaustavlja slanje, a odbijanje se vidi u prozoru', async (t) => {
  const { cloud, most } = await setup(t);
  await assert.rejects(most.link(cloud.baseUrl, 'tfk_pogresan'), /Ključ nije ispravan/);
  assert.equal(most.overview().link.status, 'none');
  await most.link(cloud.baseUrl, KEY);
  cloud.state.refuse = { status: 409, message: 'Lokal koristi Table Flow kasu' };
  await until(() => most.overview().link.status === 'refused');
  assert.match(most.overview().link.message ?? '', /Table Flow kasu/);
  cloud.state.refuse = null;
  cloud.state.key = 'tfk_nov';
  await until(() => most.overview().link.status === 'unauthorized');
  // Prazan ključ za istu adresu znači stari; posle poništavanja se odbija.
  await assert.rejects(most.link(cloud.baseUrl, ''), /Ključ nije ispravan/);
  await most.link(cloud.baseUrl, 'tfk_nov');
  await until(() => most.overview().link.status === 'online');
});

test('ključ ide samo šifrovanom vezom', () => {
  assert.equal(parseAddress(' https://api.primer.rs/ '), 'https://api.primer.rs');
  assert.equal(parseAddress('http://localhost:3000'), 'http://localhost:3000');
  for (const address of ['http://api.primer.rs', 'ftp://localhost', 'api', 'http://localhost.zlo.rs']) {
    assert.throws(() => parseAddress(address), address);
  }
});

test('prozor radi samo sa ovog računara i ne odaje ključ', async (t) => {
  const { cloud, most, view } = await setup(t);
  const server = createWindowServer(most);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;
  const send = (method: string, path: string, headers: Record<string, string> = {}, body = '') =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const req = request({ port, host: '127.0.0.1', method, path, headers }, (res) => {
        let text = '';
        res.on('data', (chunk) => (text += String(chunk)));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
      });
      req.on('error', reject);
      req.end(body);
    });

  const linked = await send('PUT', '/api/link', { origin }, JSON.stringify({ baseUrl: cloud.baseUrl, key: KEY }));
  assert.equal(linked.status, 200);
  assert.equal((await send('POST', '/api/tables/1/occupy', { origin })).status, 200);
  assert.equal(view(1).state, 'open');
  assert.equal((await send('POST', '/api/tables/1/occupy', { origin })).status, 409);

  assert.equal((await send('POST', '/api/tables/2/occupy')).status, 403);
  assert.equal((await send('POST', '/api/tables/2/occupy', { origin: 'https://zlo.rs' })).status, 403);
  assert.equal((await send('GET', '/', { host: 'zlo.rs' })).status, 403);
  assert.equal(view(2).state, 'free');
  for (const path of ['/podesavanja.json', '/../podaci/most.json', '/src/most.ts']) {
    assert.equal((await send('GET', path)).status, 404, path);
  }
  for (const path of ['/', '/style.css', '/window.js']) {
    assert.equal((await send('GET', path)).status, 200, path);
  }

  const stream = await fetch(`${origin}/api/stream`);
  const reader = stream.body!.getReader();
  const first = new TextDecoder().decode((await reader.read()).value as Uint8Array);
  await reader.cancel();
  assert.match(first, /event: state/);
  assert.ok(!first.includes(KEY));
});
