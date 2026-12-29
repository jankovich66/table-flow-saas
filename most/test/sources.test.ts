import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { type AddressInfo, connect, createServer } from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseSettings, type SourceSettings } from '../src/settings.js';
import { assertReadOnly, DatabaseSource } from '../src/sources/database.js';
import { DRIVERS } from '../src/sources/drivers.js';
import { readSlip } from '../src/sources/escpos.js';
import { FileSource } from '../src/sources/file.js';
import { PrinterSource } from '../src/sources/printer.js';
import { Polling, type Tab } from '../src/sources/source.js';
import { MemoryStorage } from '../src/storage.js';
import { tab, temporaryFolder, until } from './helpers.js';

/** Podešavanja prolaze istu proveru kao i u programu. */
function settings<T extends SourceSettings['tip']>(
  izvor: { tip: T } & Record<string, unknown>,
): Extract<SourceSettings, { tip: T }> {
  return parseSettings({ izvor }).izvor as Extract<SourceSettings, { tip: T }>;
}

test('upit koji menja bazu kase se odbija', () => {
  for (const sql of [
    'DELETE FROM racuni',
    'SELECT 1; DROP TABLE racuni',
    'WITH x AS (SELECT 1) UPDATE racuni SET a = 1',
    'SELECT * INTO kopija FROM racuni',
    'SELECT 1 /* */ ; UPDATE racuni SET a = 1',
    'EXEC sp_who',
    '',
  ]) {
    assert.throws(() => assertReadOnly(sql), /samo da čita/, sql);
  }
  assertReadOnly("SELECT id, sto FROM racuni WHERE status = 'UPDATE; DELETE' -- komentar");
  assertReadOnly('WITH o AS (SELECT * FROM racuni) SELECT id, sto FROM o;');
  assertReadOnly('SELECT id, sto, updated_at AS otvoren FROM racuni');
});

test('SQLite: čita otvorene račune i ne može da piše', async () => {
  const fajl = join(await temporaryFolder(), 'kasa.db');
  const db = new DatabaseSync(fajl);
  db.exec(`CREATE TABLE racuni (br INTEGER, sto TEXT, vreme TEXT, zatvoren INTEGER);
    INSERT INTO racuni VALUES (1, 'Bašta 3', '2026-12-26 18:05:00', 0), (2, '4', NULL, 0), (3, '5', NULL, 1);`);
  const source = new DatabaseSource(
    settings({
      tip: 'baza',
      baza: 'sqlite',
      veza: { fajl },
      upit: 'SELECT br AS ID, sto AS STO, vreme AS OTVOREN FROM racuni WHERE zatvoren = 0',
    }),
  );
  assert.deepEqual(await source.readOnce(), [
    tab('1', 'Bašta 3', new Date('2026-12-26T18:05:00')),
    tab('2', '4'),
  ]);
  await assert.rejects(DRIVERS.sqlite({ fajl }).query('UPDATE racuni SET zatvoren = 1'), /readonly/);
  await source.stop();
  db.close();
});

test('pogrešan upit i nepostojeća baza daju razumljivu grešku', async () => {
  const base = { tip: 'baza', baza: 'sqlite', veza: { fajl: 'nema.db' } } as const;
  const missing = new DatabaseSource(settings({ ...base, upit: 'SELECT 1 AS id' }));
  await assert.rejects(missing.readOnce(), /ne postoji/);
});

test('sto se zauzima odmah, a oslobađa tek posle dva ista čitanja', async () => {
  const reads: Tab[][] = [[], [tab('1', '5')], [], [tab('1', '5')], [], []];
  const seen: number[] = [];
  const polling = new Polling(() => Promise.resolve(reads.shift() ?? []), 0.005);
  polling.start({
    onTabs: (tabs) => seen.push(tabs.length),
    onError: assert.ifError,
    onNotice: assert.fail,
  });
  await until(() => seen.length >= 6);
  polling.stop();
  assert.deepEqual(seen.slice(0, 6), [0, 1, 1, 1, 1, 0]);
});

test('fajl: prazan je prazna sala, a nestao ili drugačiji fajl je greška', async () => {
  const putanja = join(await temporaryFolder(), 'stolovi.csv');
  const source = new FileSource(settings({ tip: 'fajl', putanja }));
  await assert.rejects(source.readOnce(), /ne postoji/);
  // 0x9a je „š” u kodnoj strani naših Windows programa.
  await writeFile(putanja, Buffer.from('5;2026-12-26 18:05\r\nBa\x9ata 3;\r\n', 'latin1'));
  assert.deepEqual(await source.readOnce(), [
    tab('sto-5', '5', new Date('2026-12-26T18:05')),
    tab('sto-Bašta 3', 'Bašta 3'),
  ]);
  await writeFile(putanja, '');
  assert.deepEqual(await source.readOnce(), []);
  const custom = new FileSource(settings({ tip: 'fajl', putanja, red: '^STO=(?<sto>\\d+)' }));
  await writeFile(putanja, 'nesto drugo');
  await assert.rejects(custom.readOnce(), /očekivani oblik/);
});

test('greška u podešavanjima se vidi odmah', () => {
  const sqlite = { tip: 'baza', baza: 'sqlite', veza: { fajl: 'x' }, upit: 'SELECT 1' };
  const wrong: [unknown, RegExp][] = [
    [{ izvor: { tip: 'magija' } }, /Nepoznat izvor/],
    [{ izvor: { ...sqlite, baza: 'oracle' } }, /Podržane su/],
    [{ izvor: { ...sqlite, svakihSekundi: 0 } }, /ceo broj/],
    [{ izvor: { ...sqlite, veza: { lozinak: 'x' } } }, /Nepoznato polje.*lozinak/],
    [{ izvor: { tip: 'fajl' } }, /putanja/],
    [{ stolovi: { 'Bašta 3': 'tri' } }, /ceo broj/],
    [{ stolvi: {} }, /Nepoznato polje/],
  ];
  for (const [value, message] of wrong) assert.throws(() => parseSettings(value), message);
  assert.deepEqual(parseSettings({ izvor: { tip: 'rucno' }, stolovi: { A1: 1 } }), {
    izvor: null,
    stolovi: { A1: 1 },
  });
});

test('broj stola na papiru', () => {
  const source = new PrinterSource(settings({ tip: 'stampac', stampac: 'x' }), new MemoryStorage());
  const expected: Record<string, string | undefined> = {
    'NALOG\nSto 12': '12',
    'STO: 5': '5',
    'Sto broj: 15': '15',
    'Šank - Sto 12A': '12A',
    'Сто бр 4': '4',
    'Stock 12': undefined,
    'Prosto 5': undefined,
    'Sto 100 din': undefined,
    'Sto 2 x Kafa': undefined,
    'Kafa 2': undefined,
  };
  for (const [text, table] of Object.entries(expected)) {
    assert.equal(source.tableOn(text), table, text);
  }
});

test('sa štampe se čita tekst, a ne slike i bar-kodovi', () => {
  const data = Buffer.concat([
    Buffer.from([0x1b, 0x40, 0x1b, 0x74, 18, 0x1b, 0x61, 1, 0x1d, 0x21, 0x11]),
    Buffer.from([0x1d, 0x76, 0x30, 0, 2, 0, 3, 0, 65, 66, 67, 68, 69, 70]),
    Buffer.from('NALOG ZA '),
    Buffer.from([0xe6]),
    Buffer.from('ANK\nSto: 12A\n'),
    Buffer.from([0x1d, 0x6b, 73, 3, 88, 89, 90]),
    Buffer.from('2 x Espreso'),
    Buffer.from([0x1d, 0x56, 66, 0]),
  ]);
  assert.deepEqual(readSlip(data), { text: 'NALOG ZA ŠANK\nSto: 12A\n2 x Espreso', image: true });
});

/** Mrežni štampač koji pamti šta je dobio. */
async function fakePrinter(t: TestContext) {
  const received: Buffer[] = [];
  const server = createServer((socket) => {
    const chunks: Buffer[] = [];
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => {
      received.push(Buffer.concat(chunks));
      socket.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return { received, address: `127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function openPrinterSource(t: TestContext, stampac: string, storage: MemoryStorage) {
  const source = new PrinterSource(
    { ...settings({ tip: 'stampac', stampac }), slusa: 0 },
    storage,
  );
  const seen = { tabs: [] as Tab[], notices: [] as string[] };
  source.start({
    onTabs: (tabs) => (seen.tabs = tabs),
    onError: (error) => seen.notices.push(error.message),
    onNotice: (text) => seen.notices.push(text),
  });
  t.after(() => source.stop());
  const print = async (...parts: (string | number[])[]): Promise<void> => {
    await until(() => source.port !== undefined);
    await new Promise<void>((done) => {
      const socket = connect(source.port!, '127.0.0.1', () =>
        socket.end(Buffer.concat(parts.map((part) => Buffer.from(part as string)))),
      );
      socket.on('error', () => undefined);
      socket.on('close', () => done());
    });
  };
  return { source, seen, print };
}

test('štampa stiže nepromenjena, a sto se pročita usput', async (t) => {
  const printer = await fakePrinter(t);
  const storage = new MemoryStorage();
  const first = openPrinterSource(t, printer.address, storage);
  const cut = [0x1d, 0x56, 0];
  await first.print('NALOG ZA ', [0xe6], 'ANK\nSto 7\n1 x Kafa\n', cut);
  await until(() => first.seen.tabs.length === 1 && printer.received.length === 1);
  assert.deepEqual(
    printer.received[0],
    Buffer.concat([Buffer.from('NALOG ZA '), Buffer.from([0xe6]), Buffer.from('ANK\nSto 7\n1 x Kafa\n'), Buffer.from(cut)]),
  );
  const id = first.seen.tabs[0]?.id;

  // Druga tura je isti račun, a dva naloga stižu jednom vezom.
  await first.print('NALOG\nSto 7\n', cut, 'NALOG\nSto 12\n', cut);
  await until(() => first.seen.tabs.length === 2);
  assert.equal(first.seen.tabs.find((x) => x.table === '7')?.id, id);
  await first.source.stop();

  // Most je ponovo pokrenut: stolovi su zapamćeni.
  const { source, seen, print } = openPrinterSource(t, printer.address, storage);
  await until(() => seen.tabs.length === 2);
  await print('PREDRACUN\nSto 7\n');
  assert.equal(seen.tabs.length, 2);
  await print('FISKALNI RACUN\nSto 7\nUkupno 500\n');
  await until(() => seen.tabs.length === 1);
  await print('FISKALNI RACUN\nUkupno 500\n');
  await until(() => seen.notices.length === 1);
  assert.match(seen.notices[0]!, /bez broja stola/);
  source.forget('12');
  assert.equal(seen.tabs.length, 0);
});

test('kad štampač ne radi, kasa dobija prekid umesto lažne potvrde', async (t) => {
  const { seen, print } = openPrinterSource(t, '127.0.0.1:1', new MemoryStorage());
  await print('NALOG\nSto 7\n');
  await sleep(20);
  assert.ok(seen.notices.some((text) => /Štampač ne odgovara/.test(text)));
});
