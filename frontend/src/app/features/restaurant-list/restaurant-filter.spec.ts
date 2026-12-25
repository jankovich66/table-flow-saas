import { Restaurant } from '../../core/models/api.models';
import { filterRestaurants } from './restaurant-filter';

const base: Restaurant = {
  id: '1',
  name: 'Kafana Đeram',
  slug: 'a',
  description: null,
  address: 'Ulica 1',
  city: 'Niš',
  openingTime: '09:00',
  closingTime: '23:00',
  lastSeatingTime: null,
  defaultReservationDurationMinutes: 120,
  imageUrl: null,
};
const list = [base, { ...base, id: '2', name: 'Bistro', city: 'Beograd' }];
const ids = (search: string, city = '') => filterRestaurants(list, search, city).map((r) => r.id);

describe('filterRestaurants', () => {
  it('ne zahteva kvačice', () => {
    expect(ids('nis')).toEqual(['1']);
    expect(ids('djeram')).toEqual(['1']);
  });

  it('kombinuje pretragu i grad', () => {
    expect(ids('')).toEqual(['1', '2']);
    expect(ids('', 'Beograd')).toEqual(['2']);
    expect(ids('kafana', 'Beograd')).toEqual([]);
  });
});
