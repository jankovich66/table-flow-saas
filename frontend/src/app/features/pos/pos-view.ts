import { MenuCategory, MenuItem, PaymentMethod } from '../../core/models/api.models';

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
