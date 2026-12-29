import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { errorText, UserError } from './errors.js';
import type { Most } from './most.js';
import { isRecord } from './storage.js';

const ROOT = join(import.meta.dirname, '..', '..');
/** Samo ovi fajlovi izlaze na mrežu; sve ostalo je 404. */
const FILES: Record<string, { path: string; type: string }> = {
  '/': { path: join(ROOT, 'window', 'index.html'), type: 'text/html' },
  '/style.css': { path: join(ROOT, 'window', 'style.css'), type: 'text/css' },
  '/window.js': { path: join(ROOT, 'dist', 'window', 'window.js'), type: 'text/javascript' },
};
const HOSTS = ['localhost', '127.0.0.1'];
const MAX_BODY = 10_000;
const CHANGE_DELAY_MS = 25;
/** Upozorenja zavise od vremena, a ne samo od promena. */
const TICK_MS = 10_000;

/** Stranica prozora i njeni zahtevi; dostupna samo sa ovog računara. */
export function createWindowServer(most: Most): Server {
  const screens = new Set<ServerResponse>();
  let pending: NodeJS.Timeout | undefined;
  const send = (event: string, data: unknown): void => {
    const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    screens.forEach((screen) => screen.write(message));
  };
  const push = (): void => {
    pending = undefined;
    if (screens.size > 0) send('state', most.overview());
  };
  const onChange = (): void => {
    pending ??= setTimeout(push, CHANGE_DELAY_MS);
  };
  const onNotice = (text: string): void => send('notice', text);
  most.on('change', onChange);
  most.on('notice', onNotice);
  const tick = setInterval(push, TICK_MS);

  const server = createServer((req, res) => {
    void respond(req, res).catch((error: unknown) => {
      if (error instanceof UserError) {
        sendJson(res, 409, { message: error.message });
        return;
      }
      console.error(errorText(error));
      if (res.headersSent) res.destroy();
      else sendJson(res, 500, { message: 'Most je naišao na grešku. Pokušaj ponovo.' });
    });
  });
  server.on('close', () => {
    clearInterval(tick);
    clearTimeout(pending);
    most.off('change', onChange);
    most.off('notice', onNotice);
  });

  async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isAllowed(req)) {
      sendJson(res, 403, { message: 'Most se ne otvara sa ove adrese' });
      return;
    }
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const file = FILES[pathname];
    if (req.method === 'GET' && file) {
      res.writeHead(200, {
        'Content-Type': `${file.type}; charset=utf-8`,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
      });
      res.end(await readFile(file.path));
      return;
    }
    if (req.method === 'GET' && pathname === '/api/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      screens.add(res);
      res.on('close', () => screens.delete(res));
      res.write(`event: state\ndata: ${JSON.stringify(most.overview())}\n\n`);
      return;
    }
    const table = /^\/api\/tables\/(\d{1,6})\/(occupy|release)$/.exec(pathname);
    if (req.method === 'POST' && table) {
      const number = Number(table[1]);
      if (table[2] === 'occupy') most.occupy(number);
      else most.release(number);
      sendJson(res, 200, {});
      return;
    }
    if (req.method === 'PUT' && pathname === '/api/link') {
      const body = await readJson(req);
      await most.link(String(body.baseUrl ?? ''), String(body.key ?? ''));
      sendJson(res, 200, {});
      return;
    }
    if (req.method === 'DELETE' && pathname === '/api/link') {
      most.unlink();
      sendJson(res, 200, {});
      return;
    }
    sendJson(res, 404, { message: 'Ne postoji' });
  }
  return server;
}

/**
 * Prozor nema prijavu, pa tuđa stranica otvorena u istom pregledaču ne sme da mu
 * šalje zahteve, ni preko svog domena usmerenog na ovaj računar.
 */
function isAllowed({ headers, method }: IncomingMessage): boolean {
  const host = headers.host ?? '';
  if (!HOSTS.includes(host.replace(/:\d+$/, ''))) return false;
  return method === 'GET' || headers.origin === `http://${host}`;
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > MAX_BODY) throw new UserError('Prevelik zahtev');
  }
  try {
    const body: unknown = JSON.parse(raw);
    if (isRecord(body)) return body;
  } catch {
    // Ista poruka kao za pogrešan oblik.
  }
  throw new UserError('Neispravan zahtev');
}

function sendJson(res: ServerResponse, status: number, data: object): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}
