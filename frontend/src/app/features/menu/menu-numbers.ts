import { MenuItem } from '../../core/models/api.models';

export const MAX_PRICE_RSD = 10_000_000;
export const MAX_STOCK = 1_000_000;

export function isSoldOut(item: MenuItem): boolean {
  return item.trackStock && item.stockQuantity === 0;
}

export function isOffered(item: MenuItem): boolean {
  return item.isAvailable && !isSoldOut(item);
}
