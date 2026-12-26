/** Granica za jedan račun; iznosi moraju da stanu u INTEGER kolonu. */
export const MAX_ORDER_TOTAL_RSD = 1_000_000_000;

export interface PricedLine {
  unitPriceRsd: number;
  quantity: number;
}

export function subtotalOf(lines: PricedLine[]): number {
  return lines.reduce(
    (sum, { unitPriceRsd, quantity }) => sum + unitPriceRsd * quantity,
    0,
  );
}

/** Iznos sa popustom, zaokružen na ceo dinar. Isto računa i kasa. */
export function discounted(subtotal: number, percent: number): number {
  return Math.round((subtotal * (100 - percent)) / 100);
}
