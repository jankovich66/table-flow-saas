const STORAGE_KEY = 'table-flow.codes';
/** Isto kao na serveru: dolazak može da se potvrdi 15 minuta ranije. */
const EARLY_MS = 15 * 60_000;

/** Bez imena i telefona: telefon mogu da koriste i drugi. */
export interface SavedCode {
  restaurantSlug: string;
  code: string;
  startTime: string;
  endTime: string;
}

/** Kodovi rezervacija sa ovog uređaja, da ih gost ne kuca za stolom. */
export function rememberCode({ restaurantSlug, code, startTime, endTime }: SavedCode): void {
  const others = read().filter((saved) => !isSame(saved, restaurantSlug, code));
  write([...others, { restaurantSlug, code, startTime, endTime }]);
}

export function forgetCode(restaurantSlug: string, code: string): void {
  write(read().filter((saved) => !isSame(saved, restaurantSlug, code)));
}

/** Kod rezervacije koja je u tom lokalu upravo na redu. */
export function savedCodeFor(restaurantSlug: string, now = Date.now()): string | null {
  return (
    read()
      .filter(
        (saved) =>
          saved.restaurantSlug === restaurantSlug && Date.parse(saved.startTime) - EARLY_MS <= now,
      )
      .sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))[0]?.code ?? null
  );
}

function isSame(saved: SavedCode, restaurantSlug: string, code: string): boolean {
  return saved.restaurantSlug === restaurantSlug && saved.code === code;
}

function read(): SavedCode[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as SavedCode[];
    return saved.filter(({ endTime }) => Date.parse(endTime) > Date.now());
  } catch {
    return [];
  }
}

function write(codes: SavedCode[]): void {
  try {
    if (codes.length > 0) localStorage.setItem(STORAGE_KEY, JSON.stringify(codes));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Bez skladišta gost kod upisuje ručno.
  }
}
