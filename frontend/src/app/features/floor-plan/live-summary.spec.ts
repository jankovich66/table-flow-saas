import { Restaurant, TableAvailability } from '../../core/models/api.models';
import { closedNotice, summarize } from './live-summary';

const cafe: Restaurant = {
  id: 'r1',
  name: 'Kafeterija',
  slug: 'kafeterija',
  description: null,
  address: '',
  city: '',
  openingTime: '07:00',
  closingTime: '01:00',
  lastSeatingTime: null,
  defaultReservationDurationMinutes: 60,
  imageUrl: null,
  venueType: 'CAFE',
  bookingMode: 'LIVE_ONLY',
};
const table = (id: string, zoneId: string, occupiedUntil: string | null = null) =>
  ({
    id,
    zoneId,
    status: occupiedUntil ? 'OCCUPIED' : 'FREE',
    occupiedUntil,
  }) as TableAvailability;
/** Lokalno vreme je sat ispred UTC. */
const at = (time: string) => Date.parse(`2027-01-15T${time}:00Z`);

describe('Prikaz uživo', () => {
  it('broji slobodne stolove po zonama i prvo oslobađanje', () => {
    const zones = [
      { id: 'sala', name: 'Sala' },
      { id: 'basta', name: 'Bašta' },
    ];
    const tables = [
      table('1', 'sala'),
      table('2', 'sala', '2027-01-15T18:40:00.000Z'),
      table('3', 'basta', '2027-01-15T18:10:00.000Z'),
    ];
    expect(summarize(zones, tables)).toEqual({
      free: 1,
      total: 3,
      zones: [
        { name: 'Sala', free: 1 },
        { name: 'Bašta', free: 0 },
      ],
      nextFreeAt: '2027-01-15T18:10:00.000Z',
    });
    expect(summarize(zones, [tables[0]]).nextFreeAt).toBeNull();
  });

  it('javlja kada lokal ne radi i kada se otvara', () => {
    expect(closedNotice(cafe, at('12:00'))).toBeNull();
    // 00:30 pripada prethodnoj večeri.
    expect(closedNotice(cafe, at('23:30'))).toBeNull();
    expect(closedNotice(cafe, at('03:00'))).toContain('Otvara se danas u 07:00');
    const early = { ...cafe, closingTime: '20:00' };
    expect(closedNotice(early, at('19:00'))).toContain('Otvara se sutra u 07:00');
    expect(closedNotice({ ...cafe, lastSeatingTime: '19:00' }, at('18:30'))).toContain('19:00');
    expect(closedNotice({ ...cafe, closingTime: '07:00' }, at('03:00'))).toBeNull();
  });
});
