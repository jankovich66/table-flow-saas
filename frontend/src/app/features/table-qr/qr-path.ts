import { encode } from 'uqr';

/** QR kod kao jedna SVG putanja, da ostane oštar u svakoj veličini. */
export function qrPath(text: string): { path: string; size: number } {
  // Viši nivo ispravke: nalepnica se vremenom izgrebe i zaprlja. Ivica od
  // četiri polja je deo standarda, bez nje neki telefoni ne prepoznaju kod.
  const { data, size } = encode(text, { ecc: 'Q', border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return { path, size };
}
