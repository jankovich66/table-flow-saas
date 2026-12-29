import type { Overview, TableView } from '../src/types.js';

/** Chrome i Edge: mali prozor koji ostaje iznad programa kase. */
interface PictureInPicture {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}
declare global {
  interface Window {
    documentPictureInPicture?: PictureInPicture;
  }
}

const app = document.getElementById('app') as HTMLElement;
const floor = find('floor');
const settings = find('settings') as HTMLFormElement;
const address = find('address') as HTMLInputElement;
const key = find('key') as HTMLInputElement;
const linkButton = find('link');
const floatButton = find('float');

let state: Overview | null = null;
let connected = false;

/** Traži u samom prozoru, jer on može da pređe u izdvojeni dokument. */
function find(id: string): HTMLElement {
  const found = app.querySelector<HTMLElement>(`#${id}`);
  if (!found) throw new Error(`Nedostaje #${id}`);
  return found;
}

const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('sr-Latn-RS', { hour: '2-digit', minute: '2-digit' });

// --- server ----------------------------------------------------------------

async function api(method: string, path: string, body?: object): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new Error('Most ne odgovara. Proveri da li je pokrenut.');
  }
  if (response.ok) return;
  const { message } = (await response.json()) as { message: string };
  throw new Error(message);
}

const stream = new EventSource('/api/stream');
stream.addEventListener('state', (event: MessageEvent<string>) => {
  state = JSON.parse(event.data) as Overview;
  connected = true;
  render();
});
stream.addEventListener('notice', (event: MessageEvent<string>) =>
  say(JSON.parse(event.data) as string, { error: true }),
);
stream.onerror = () => {
  connected = false;
  render();
};

// --- stolovi ---------------------------------------------------------------

/** Dugmad se ne prave ponovo, da dodir ne padne između dva osvežavanja. */
let buttons = new Map<number, HTMLButtonElement>();
let layout = '';

function render(): void {
  renderLink();
  if (!state) return;
  find('name').textContent = state.restaurantName ?? 'Table Flow Most';
  const { tables, link } = state;
  const empty = find('empty');
  empty.hidden = tables.length > 0;
  empty.textContent =
    link.status === 'none'
      ? 'Poveži most sa Table Flow-om da se ovde pojave stolovi.'
      : 'U Table Flow-u još nema nacrtanih stolova.';
  find('legend').hidden = tables.length === 0 || state.source.automatic;

  const nextLayout = JSON.stringify(tables.map((t) => [t.zone, t.number]));
  if (nextLayout !== layout) {
    layout = nextLayout;
    buildFloor(tables);
  }
  for (const table of tables) paint(table);
  for (const zone of floor.querySelectorAll<HTMLElement>('.zone')) {
    const inZone = tables.filter((t) => t.zone === zone.dataset.name);
    const free = inZone.filter((t) => t.state === 'free').length;
    setText(zone.querySelector('h2 span'), `slobodno ${free} od ${inZone.length}`);
  }
  announce(tables);
}

function buildFloor(tables: TableView[]): void {
  buttons = new Map();
  const zones = new Map<string, HTMLElement>();
  for (const { zone, number } of tables) {
    let grid = zones.get(zone);
    if (!grid) {
      grid = element('div', 'tables');
      zones.set(zone, grid);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table';
    button.append(element('strong'), element('span', 'state'), element('span', 'booking'));
    button.addEventListener('click', () => pick(number));
    buttons.set(number, button);
    grid.append(button);
  }
  floor.replaceChildren(
    ...[...zones].map(([name, grid]) => {
      const section = element('section', 'zone');
      section.dataset.name = name;
      const heading = element('h2');
      heading.append(name, element('span'));
      section.append(heading, grid);
      return section;
    }),
  );
}

function paint(table: TableView): void {
  const button = buttons.get(table.number);
  if (!button) return;
  button.dataset.state = table.state;
  button.dataset.late = String(table.late);
  setText(button.querySelector('strong'), String(table.number));
  setText(button.querySelector('.state'), stateText(table));
  setText(
    button.querySelector('.booking'),
    table.reservedAt ? `Rezervacija ${clock(table.reservedAt)}` : '',
  );
}

function stateText({ state: value, openedAt }: TableView): string {
  switch (value) {
    case 'free':
      return 'Slobodan';
    case 'open':
      return openedAt ? `Zauzet od ${clock(openedAt)}` : 'Zauzet';
    case 'panel':
      return 'Zauzet';
    case 'held':
      return 'Neko ga rezerviše';
    case 'reserved':
      return 'Rezervisan';
  }
}

function pick(number: number): void {
  const table = state?.tables.find((t) => t.number === number);
  if (!table) return;
  const booking = table.reservedAt ? clock(table.reservedAt) : null;
  if (table.state === 'open' && table.manual) {
    void run(() => api('POST', `/tables/${number}/release`), () =>
      say(`Sto ${number} je slobodan.`, { undo: number }),
    );
  } else if (table.state === 'open') {
    ask({
      title: `Sto ${number} je otvoren u kasi`,
      text: 'Oslobodiće se sam kada račun zatvoriš u kasi. Ovde ga oslobodi samo ako je račun zaboravljen.',
      yes: 'Sto je prazan',
      action: () => api('POST', `/tables/${number}/release`),
      done: `Sto ${number} je slobodan.`,
    });
  } else if (table.state === 'panel') {
    say(`Goste za stolom ${number} je upisao konobar panel. Tamo ga i oslobodi.`);
  } else if (table.state === 'free' && !booking) {
    void occupy(number);
  } else {
    ask({
      title: booking ? `Sto ${number}, rezervacija u ${booking}` : `Sto ${number}`,
      text: booking
        ? 'Ako je stigao gost sa rezervacijom, upiši i njegov kod u konobar panelu. Druge goste upozori do kada mogu da sede.'
        : 'Neko upravo bira ovaj sto na sajtu. Ako su gosti već seli, njegov izbor se prekida.',
      yes: 'Gosti su seli',
      action: () => api('POST', `/tables/${number}/occupy`),
      done: `Sto ${number} je zauzet.`,
    });
  }
}

const occupy = (number: number): Promise<void> =>
  run(() => api('POST', `/tables/${number}/occupy`), () => say(`Sto ${number} je zauzet.`));

async function run(action: () => Promise<void>, done: () => void): Promise<void> {
  try {
    await action();
    done();
  } catch (error) {
    say(error instanceof Error ? error.message : String(error), { error: true });
  }
}

// --- upozorenja ------------------------------------------------------------

let announced = new Set<string>();

/** Zvuk samo za novo upozorenje: konobar gleda u kasu, a ne u ovaj prozor. */
function announce(tables: TableView[]): void {
  const late = tables.filter((t) => t.late);
  const current = new Set(late.map((t) => `${t.number}:${t.reservedAt}`));
  const fresh = late.filter((t) => !announced.has(`${t.number}:${t.reservedAt}`));
  announced = current;
  const [first] = fresh;
  if (!first?.reservedAt) return;
  say(`Sto ${first.number} ima rezervaciju u ${clock(first.reservedAt)}, a gosti još sede.`);
  beep();
}

function beep(): void {
  try {
    const audio = new AudioContext();
    for (const [i, frequency] of [660, 880].entries()) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = frequency;
      volume.gain.value = 0.15;
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + i * 0.18);
      tone.stop(audio.currentTime + i * 0.18 + 0.15);
    }
    setTimeout(() => void audio.close(), 1000);
  } catch {
    // Bez zvuka: upozorenje je i dalje na ekranu.
  }
}

let messageTimer: number | undefined;

function say(text: string, { error = false, undo }: { error?: boolean; undo?: number } = {}): void {
  const box = find('message');
  box.dataset.error = String(error);
  box.hidden = false;
  setText(find('message-text'), text);
  const button = find('undo');
  button.hidden = undo === undefined;
  button.onclick = () => {
    if (undo !== undefined) void occupy(undo);
  };
  clearTimeout(messageTimer);
  // „Vrati” nestaje malo pre nego što most zaista javi da je sto slobodan.
  messageTimer = setTimeout(() => (box.hidden = true), undo === undefined ? 6000 : 4700);
}

interface Question {
  title: string;
  text: string;
  yes: string;
  action: () => Promise<void>;
  done: string;
}

function ask({ title, text, yes, action, done }: Question): void {
  const sheet = find('ask');
  setText(find('ask-title'), title);
  setText(find('ask-text'), text);
  const confirm = find('ask-yes');
  setText(confirm, yes);
  confirm.onclick = () => {
    sheet.hidden = true;
    void run(action, () => say(done));
  };
  find('message').hidden = true;
  sheet.hidden = false;
  confirm.focus();
}

find('ask-no').addEventListener('click', () => (find('ask').hidden = true));
app.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') find('ask').hidden = true;
});

// --- povezivanje -----------------------------------------------------------

/** Dve veze mogu da puknu: sa kasom i sa internetom. Prikazuje se ona koja smeta. */
function linkView(): [tone: string, text: string] {
  if (!connected) return ['bad', 'Most ne odgovara. Proveri da li je pokrenut.'];
  if (!state) return ['', 'Učitavanje…'];
  const { link, source, unknownTables } = state;
  if (link.status === 'none') return ['', 'Nije povezano'];
  if (link.status === 'unauthorized' || link.status === 'refused') {
    return ['bad', link.message ?? 'Table Flow je odbio vezu'];
  }
  if (source.error) return ['bad', `Kasa se ne čita: ${source.error}`];
  if (link.status === 'connecting') return ['', 'Povezivanje…'];
  if (link.status === 'offline') {
    const since = link.lastSyncAt ? ` od ${clock(link.lastSyncAt)}` : '';
    return ['bad', `Bez veze${since}. Stolovi se pamte i šalju kad se veza vrati.`];
  }
  if (unknownTables.length > 0) {
    return ['warn', `Nepovezani stolovi iz kase: ${unknownTables.join(', ')}`];
  }
  return ['good', source.automatic ? 'Povezano, stolovi se čitaju iz kase' : 'Povezano'];
}

function renderLink(): void {
  const [tone, text] = linkView();
  linkButton.dataset.tone = tone;
  setText(find('link-text'), text);
}

function openSettings(open: boolean): void {
  settings.hidden = !open;
  linkButton.setAttribute('aria-expanded', String(open));
  if (!open) return;
  address.value = state?.link.baseUrl ?? '';
  key.value = '';
  const hint = state?.link.keyHint;
  key.placeholder = hint ? `sačuvan, završava se na ${hint}` : 'tfk_…';
  find('unlink').hidden = !hint;
  setText(find('settings-error'), '');
  address.focus();
}

linkButton.addEventListener('click', () => openSettings(settings.hidden));
settings.addEventListener('submit', (event) => {
  event.preventDefault();
  const submit = settings.querySelector<HTMLButtonElement>('[type=submit]');
  if (!submit || submit.disabled) return;
  submit.disabled = true;
  setText(submit, 'Povezivanje…');
  setText(find('settings-error'), '');
  api('PUT', '/link', { baseUrl: address.value, key: key.value })
    .then(() => {
      openSettings(false);
      say('Most je povezan.');
    })
    .catch((error: unknown) =>
      setText(find('settings-error'), error instanceof Error ? error.message : String(error)),
    )
    .finally(() => {
      submit.disabled = false;
      setText(submit, 'Poveži');
    });
});
find('unlink').addEventListener('click', () => {
  openSettings(false);
  void run(() => api('DELETE', '/link'), () => say('Veza je prekinuta.'));
});

// --- prozor iznad kase -----------------------------------------------------

floatButton.hidden = !window.documentPictureInPicture;
floatButton.addEventListener('click', () => {
  void float().catch((error: unknown) =>
    say(`Prozor ne može da se izdvoji: ${String(error)}`, { error: true }),
  );
});

async function float(): Promise<void> {
  const floating = await window.documentPictureInPicture?.requestWindow({ width: 400, height: 640 });
  if (!floating) return;
  const target = floating.document;
  target.documentElement.lang = document.documentElement.lang;
  target.title = document.title;
  const style = target.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('/style.css', location.href).href;
  target.head.append(style);
  target.body.append(app);
  floatButton.hidden = true;
  const note = element('p', 'floating');
  note.textContent = 'Stolovi stoje iznad kase. Ovaj prozor ne zatvaraj, samo ga spusti.';
  document.body.append(note);
  floating.addEventListener('pagehide', () => {
    note.remove();
    document.body.append(app);
    floatButton.hidden = false;
  });
}

// --- pomoćno ---------------------------------------------------------------

function element(tag: string, className = ''): HTMLElement {
  const created = document.createElement(tag);
  created.className = className;
  return created;
}

/** Bez promene se ne dira, da čitač ekrana ne ponavlja isto. */
function setText(target: Element | null, text: string): void {
  if (target && target.textContent !== text) target.textContent = text;
}

render();
