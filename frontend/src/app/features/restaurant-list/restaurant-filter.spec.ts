import { Restaurant, VenueType } from '../../core/models/api.models';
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
  venueType: 'RESTAURANT',
  bookingMode: 'RESERVATIONS_AND_LIVE',
};
const list = [base, { ...base, id: '2', name: 'Bistro', city: 'Beograd' }];
const ids = (search: string, city = '') => filterRestaurants(list, search, city).map((r) => r.id);

describe('filterRestaurants', () => {
  it('ne zahteva kvačice', () => {
    expect(ids('nis')).toEqual(['1']);
    expect(ids('djeram')).toEqual(['1']);
  });

  it('razdvaja restorane i kafiće', () => {
    const cafe: Restaurant = { ...base, id: '3', name: 'Kafeterija', venueType: 'CAFE' };
    const byType = (type: VenueType | null, search = '') =>
      filterRestaurants([...list, cafe], search, '', type).map((r) => r.id);
    expect(byType(null)).toEqual(['1', '2', '3']);
    expect(byType('RESTAURANT')).toEqual(['1', '2']);
    expect(byType('CAFE')).toEqual(['3']);
    expect(byType('CAFE', 'bistro')).toEqual([]);
  });

  it('kombinuje pretragu i grad', () => {
    expect(ids('')).toEqual(['1', '2']);
    expect(ids('', 'Beograd')).toEqual(['2']);
    expect(ids('kafana', 'Beograd')).toEqual([]);
  });
});
