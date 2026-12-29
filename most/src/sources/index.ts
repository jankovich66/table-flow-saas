import type { SourceSettings } from '../settings.js';
import type { Storage } from '../storage.js';
import { DatabaseSource } from './database.js';
import { FileSource } from './file.js';
import { PrinterSource } from './printer.js';
import type { Source } from './source.js';

/** Nov način čitanja kase dodaje se ovde; ostatak mosta ga ne razlikuje. */
export function createSource(settings: SourceSettings, storage: Storage): Source {
  switch (settings.tip) {
    case 'baza':
      return new DatabaseSource(settings);
    case 'fajl':
      return new FileSource(settings);
    case 'stampac':
      return new PrinterSource(settings, storage);
  }
}
