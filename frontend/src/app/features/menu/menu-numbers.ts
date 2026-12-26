import { MenuItem } from '../../core/models/api.models';

export const MAX_PRICE_RSD = 10_000_000;
export const MAX_STOCK = 1_000_000;

/** 1200 -> "1.200" */
export function formatWhole(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/g, '.');
}

/** Prihvata "1200", "1.200" i "1 200"; pare i sve ostalo odbija sa null. */
export function parseWhole(text: string, max: number): number | null {
  const value = text.trim();
  if (!/^(\d+|\d{1,3}([. ]\d{3})+)$/.test(value)) return null;
  const number = Number(value.replace(/[. ]/g, ''));
  return number <= max ? number : null;
}

export function isSoldOut(item: MenuItem): boolean {
  return item.trackStock && item.stockQuantity === 0;
}

export function isOffered(item: MenuItem): boolean {
  return item.isAvailable && !isSoldOut(item);
}
