import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { errorText, hasCode } from './errors.js';
import { parseSettings, type Settings } from './settings.js';

/** Folder `most`, bez obzira na to odakle je program pokrenut. */
export const FOLDER = join(import.meta.dirname, '..', '..');
const PATH = process.env.MOST_PODESAVANJA ?? join(FOLDER, 'podesavanja.json');

/** Bez fajla se stolovi vode ručno; neispravan fajl zaustavlja program. */
export function readSettings(): Settings {
  let text: string;
  try {
    text = readFileSync(PATH, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return { izvor: null, stolovi: {} };
    throw error;
  }
  try {
    // Notepad na početak fajla ume da doda BOM.
    return parseSettings(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch (error) {
    throw new Error(`Podešavanja nisu ispravna (${PATH}): ${errorText(error)}`, { cause: error });
  }
}
