/** "4958" → "49 58", da se lakše pročita i izgovori. */
export function formatCode(code: string): string {
  return `${code.slice(0, 2)} ${code.slice(2)}`;
}

/** Četiri cifre iz upisanog teksta, ili null ako ih nema tačno toliko. */
export function parseCode(text: string): string | null {
  const code = text.replace(/[\s-]/g, '');
  return /^\d{4}$/.test(code) ? code : null;
}
