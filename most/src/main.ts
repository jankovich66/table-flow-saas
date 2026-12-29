import { join } from 'node:path';
import { errorText, hasCode } from './errors.js';
import { Most } from './most.js';
import { FOLDER, readSettings } from './read-settings.js';
import { createSource } from './sources/index.js';
import { FileStorage } from './storage.js';
import { createWindowServer } from './window-server.js';

const PORT = Number(process.env.MOST_PORT ?? 4310);

try {
  const { izvor, stolovi } = readSettings();
  const storage = new FileStorage(join(process.env.MOST_PODACI ?? join(FOLDER, 'podaci'), 'most.json'));
  const most = new Most({
    storage,
    source: izvor && createSource(izvor, storage),
    tableNumbers: stolovi,
  });
  const server = createWindowServer(most);
  server.on('error', (error) => {
    console.error(
      hasCode(error, 'EADDRINUSE')
        ? `Port ${PORT} je zauzet. Most je možda već pokrenut: http://localhost:${PORT}`
        : errorText(error),
    );
    process.exit(1);
  });
  // Tek kada je port naš: dva mosta ne smeju istovremeno da javljaju stolove.
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Most radi na http://localhost:${PORT}`);
    console.log('Ovaj prozor ostavi otvoren, samo ga spusti.');
    most.start();
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => {
      server.closeAllConnections();
      server.close();
      void most.stop().finally(() => process.exit(0));
    });
  }
} catch (error) {
  console.error(errorText(error));
  process.exit(1);
}
