/** Naša slova u kodnim stranama koje koriste štampači za račune. */
const CODE_PAGES: Record<string, Record<number, string>> = {
  cp852: {
    0x9f: 'č', 0x86: 'ć', 0xa7: 'ž', 0xe7: 'š', 0xd0: 'đ',
    0xac: 'Č', 0x8f: 'Ć', 0xa6: 'Ž', 0xe6: 'Š', 0xd1: 'Đ',
  },
  cp1250: {
    0xe8: 'č', 0xe6: 'ć', 0x9e: 'ž', 0x9a: 'š', 0xf0: 'đ',
    0xc8: 'Č', 0xc6: 'Ć', 0x8e: 'Ž', 0x8a: 'Š', 0xd0: 'Đ',
  },
};
const cp1251 = new TextDecoder('windows-1251');

const ESC = 0x1b;
const FS = 0x1c;
const GS = 0x1d;
const DLE = 0x10;

/** Koliko bajtova ide posle komande; ostale dvoslovne imaju jedan. */
const ESC_ARGS: Record<string, number | 'nul' | 'image'> = {
  '@': 0, '2': 0, '<': 0, '=': 1, $: 2, '\\': 2, D: 'nul', p: 3, c: 2, '*': 'image', i: 0, m: 0,
};
const GS_ARGS: Record<string, number | 'cut' | 'raster' | 'barcode' | 'block' | 'block4'> = {
  L: 2, W: 2, $: 2, '\\': 2, P: 2, V: 'cut', v: 'raster', k: 'barcode', '(': 'block', '8': 'block4', ':': 0, '^': 3,
};

export interface Slip {
  text: string;
  /** Kasa štampa račun kao sliku. */
  image: boolean;
}

/**
 * Izdvaja čitljiv tekst iz podataka za štampač. Slike i bar-kodovi se preskaču,
 * da njihovi bajtovi ne bi ličili na tekst.
 */
export function readSlip(data: Buffer, codePage = 'cp852'): Slip {
  let text = '';
  let image = false;
  let i = 0;
  // Odsečen papir: bajt koji nedostaje računa se kao nula.
  const at = (offset: number): number => data[i + offset] ?? 0;
  const skipToNul = (from: number): void => {
    i += from;
    while (i < data.length && data[i] !== 0) i++;
    i++;
  };
  while (i < data.length) {
    const byte = at(0);
    if (byte === DLE) {
      i += 3;
    } else if (byte === FS) {
      i += at(1) === 0x70 ? 4 : 2;
    } else if (byte === ESC) {
      const command = String.fromCharCode(at(1));
      const args = ESC_ARGS[command] ?? 1;
      if (args === 'nul') {
        skipToNul(2);
      } else if (args === 'image') {
        const columns = at(3) + at(4) * 256;
        i += 5 + columns * (at(2) >= 32 ? 3 : 1);
        image = true;
      } else {
        if (command === 'd' || command === 'J') text += '\n';
        i += 2 + args;
      }
    } else if (byte === GS) {
      const args = GS_ARGS[String.fromCharCode(at(1))] ?? 1;
      if (args === 'cut') {
        text += '\n';
        i += at(2) === 65 || at(2) === 66 ? 4 : 3;
      } else if (args === 'raster') {
        i += 8 + (at(4) + at(5) * 256) * (at(6) + at(7) * 256);
        image = true;
      } else if (args === 'barcode') {
        if (at(2) >= 65) i += 4 + at(3);
        else skipToNul(3);
      } else if (args === 'block') {
        image ||= at(2) === 0x4c;
        i += 5 + at(3) + at(4) * 256;
      } else if (args === 'block4') {
        i += 7 + at(3) + at(4) * 256 + at(5) * 65536 + at(6) * 16777216;
        image = true;
      } else {
        i += 2 + args;
      }
    } else {
      if (byte === 0x0a || byte === 0x0d) text += '\n';
      else if (byte === 0x09) text += ' ';
      else if (byte >= 0x20) text += decode(byte, codePage);
      i++;
    }
  }
  return { text: text.replace(/\n{2,}/g, '\n').trim(), image };
}

function decode(byte: number, codePage: string): string {
  if (byte < 0x80) return String.fromCharCode(byte);
  if (codePage === 'cp1251') return cp1251.decode(Uint8Array.of(byte));
  return CODE_PAGES[codePage]?.[byte] ?? '?';
}

/** Mesto kraja prvog isečenog papira, ili -1: jedan priključak može da nosi više naloga. */
export function cutPosition(data: Buffer): number {
  for (let i = 0; i + 2 < data.length; i++) {
    if (data[i] === GS && data[i + 1] === 0x56) {
      return i + (data[i + 2] === 65 || data[i + 2] === 66 ? 4 : 3);
    }
    if (data[i] === ESC && (data[i + 1] === 0x69 || data[i + 1] === 0x6d)) return i + 2;
  }
  return -1;
}
