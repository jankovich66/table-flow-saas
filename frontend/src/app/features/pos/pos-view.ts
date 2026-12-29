import {
  MenuCategory,
  MenuItem,
  PaymentMethod,
  StaffReservation,
  TableAvailability,
} from '../../core/models/api.models';

export const DISCOUNTS = [0, 5, 10, 15, 20] as const;

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Gotovina',
  CARD: 'Kartica',
  OTHER: 'Ostalo',
};

/** Isto zaokruživanje kao na serveru, inače bi naplata bila odbijena. */
export function discounted(subtotal: number, percent: number): number {
  return Math.round((subtotal * (100 - percent)) / 100);
}

/** "Čaj" -> "caj", da pretraga radi i bez naših slova. */
export function plain(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/\p{M}/gu, '').trim();
}

/** Pretraga ide kroz ceo cenovnik i traži svaku upisanu reč. */
export function searchMenu(menu: MenuCategory[], query: string): MenuItem[] {
  const words = plain(query).split(/\s+/);
  return menu
    .flatMap(({ items }) => items)
    .filter((item) => {
      const text = plain(`${item.name} ${item.sku ?? ''}`);
      return words.every((word) => text.includes(word));
    });
}

const MINUTE_MS = 60_000;
/** Za rezervaciju u ovom roku konobar potvrđuje da zna do kada gost može da ostane. */
export const GUARD_MINUTES = 120;
/** Ispod ovoga se sto ne otvara, a na zauzetom se pali upozorenje. */
export const ALERT_MINUTES = 20;

/** Gost je preko QR-a javio da je stigao, a za stolom još nema računa. */
export const UNSERVED_MINUTES = 10;
/** Dolazak može da se upiše najranije ovoliko pre početka; isto kao na serveru. */
export const EARLY_MINUTES = 15;

export function minutesUntil(iso: string, now: number): number {
  return (Date.parse(iso) - now) / MINUTE_MS;
}

/** Prva rezervacija koja tek dolazi na sto u zadatom roku. */
export function nextReservation(
  upcoming: StaffReservation[],
  tableId: string,
  now: number,
  withinMinutes: number,
): StaffReservation | null {
  return (
    upcoming.find(
      (reservation) =>
        reservation.tableId === tableId &&
        Date.parse(reservation.endTime) > now &&
        minutesUntil(reservation.startTime, now) < withinMinutes,
    ) ?? null
  );
}

/** Slobodan sto bez skore rezervacije: dovoljno velik, pa što bliži i manji. */
export function suggestTable(
  tables: TableAvailability[],
  upcoming: StaffReservation[],
  near: TableAvailability,
  guests: number,
  now: number,
): TableAvailability | null {
  const distance = ({ zoneId, x, y }: TableAvailability) =>
    (zoneId === near.zoneId ? 0 : 10_000) + Math.hypot(x - near.x, y - near.y);
  return (
    tables
      .filter(
        (table) =>
          table.id !== near.id &&
          table.status === 'FREE' &&
          table.capacity >= guests &&
          !nextReservation(upcoming, table.id, now, GUARD_MINUTES),
      )
      .sort((a, b) => distance(a) - distance(b) || a.capacity - b.capacity)[0] ?? null
  );
}

/** "Marko Kostić" → "Marko K.", da stane na vrh kase. */
export function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${[...last][0].toUpperCase()}.` : first;
}

/** 1 osoba, 3 osobe, 5 osoba, 21 osoba. */
export function people(count: number): string {
  const few = [2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100);
  return `${count} ${few ? 'osobe' : 'osoba'}`;
}
