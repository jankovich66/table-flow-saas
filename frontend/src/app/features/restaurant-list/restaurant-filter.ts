import { Restaurant } from '../../core/models/api.models';

/** "Niš" i "nis" su isto pri pretrazi. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('đ', 'dj')
    .trim();
}

export function filterRestaurants(
  restaurants: Restaurant[],
  search: string,
  city: string,
): Restaurant[] {
  const term = normalize(search);
  return restaurants.filter(
    (r) =>
      (!city || r.city === city) &&
      (!term ||
        [r.name, r.city, r.address, r.description ?? ''].some((v) => normalize(v).includes(term))),
  );
}
