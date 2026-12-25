import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { ReservationsApi } from '../../core/api/reservations.api';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  RestaurantAvailability,
  StaffReservation,
  TableAvailability,
} from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ClockService } from '../../core/time/clock.service';
import { splitByRelevance } from './reservation-view';
import { StaffStore } from './staff.store';

const NOW = Date.parse('2027-01-15T18:00:00Z');
const at = (time: string) => `2027-01-15T${time}:00.000Z`;

function table(n: number, status: TableAvailability['status']): TableAvailability {
  return {
    id: `t${n}`,
    zoneId: n < 10 ? 'sala' : 'basta',
    tableNumber: n,
    capacity: 4,
    shape: 'ROUND',
    x: 0,
    y: 0,
    width: 90,
    height: 90,
    rotation: 0,
    status,
    occupiedUntil: null,
    expiresAt: null,
  };
}

function reservation(
  id: string,
  tableNumber: number,
  start: string,
  end: string,
  status: StaffReservation['status'] = 'CONFIRMED',
): StaffReservation {
  return {
    id,
    restaurantId: 'r1',
    tableId: `t${tableNumber}`,
    tableNumber,
    startTime: at(start),
    endTime: at(end),
    guestCount: 2,
    guestName: id,
    guestPhone: null,
    status,
    expiresAt: null,
  };
}

const restaurant = { id: 'r1', name: 'Test', slug: 'test' };
const availability: RestaurantAvailability = {
  restaurant: {
    ...restaurant,
    description: null,
    address: '',
    city: '',
    openingTime: '09:00',
    closingTime: '23:00',
    imageUrl: null,
  },
  startTime: at('18:00'),
  endTime: at('18:15'),
  zones: [
    { id: 'basta', name: 'Bašta' },
    { id: 'sala', name: 'Glavna sala' },
  ],
  tables: [table(1, 'FREE'), table(2, 'RESERVED'), table(10, 'FREE')],
};
const list = [
  reservation('prosla', 2, '14:00', '16:00', 'COMPLETED'),
  reservation('u toku', 2, '17:00', '19:00'),
  reservation('otkazana', 1, '18:30', '20:00', 'CANCELLED'),
  reservation('veceras', 1, '19:30', '21:30'),
  reservation('basta', 10, '20:00', '22:00'),
];

describe('StaffStore', () => {
  let store: StaffStore;
  let api: jasmine.SpyObj<ReservationsApi>;

  beforeEach(() => {
    api = jasmine.createSpyObj<ReservationsApi>('ReservationsApi', [
      'listForDay',
      'walkIn',
      'setStatus',
    ]);
    api.listForDay.and.returnValue(of(list));
    TestBed.configureTestingModule({
      providers: [
        StaffStore,
        { provide: ReservationsApi, useValue: api },
        { provide: RestaurantsApi, useValue: { availability: () => of(availability) } },
        { provide: AuthStore, useValue: { user: signal({ restaurant }) } },
        { provide: RealtimeService, useValue: { status: signal('online'), watch: () => NEVER } },
        { provide: ClockService, useValue: { now: signal(NOW) } },
      ],
    });
    store = TestBed.inject(StaffStore);
  });

  it('slobodan sto nudi walk-in i prepoznaje sledeću rezervaciju', () => {
    store.selectTable(availability.tables[0]);
    expect(store.selectedReservation()).toBeNull();
    expect(store.nextReservation()?.id).toBe('veceras');
  });

  it('zauzet sto prikazuje rezervaciju koja je u toku', () => {
    store.selectTable(availability.tables[1]);
    expect(store.selectedReservation()?.id).toBe('u toku');
  });

  it('red iz liste otvara baš tu rezervaciju i njenu zonu', () => {
    expect(store.activeZoneId()).toBe('sala');
    store.selectReservation(list[4]);
    expect(store.selectedReservation()?.id).toBe('basta');
    expect(store.activeZoneId()).toBe('basta');
  });

  it('walk-in šalje svoj restoran, zatvara panel i osvežava', () => {
    api.walkIn.and.returnValue(of(list[1]));
    store.selectTable(availability.tables[0]);
    store.seatWalkIn(availability.tables[0], 3, 60);

    expect(api.walkIn).toHaveBeenCalledOnceWith({
      restaurantId: 'r1',
      tableId: 't1',
      guestCount: 3,
      durationMinutes: 60,
    });
    expect(store.selectedTable()).toBeNull();
    expect(store.message()).toContain('Sto 1');
    expect(api.listForDay).toHaveBeenCalledTimes(2);
  });

  it('konflikt ostavlja panel otvoren sa objašnjenjem', () => {
    api.setStatus.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    store.selectTable(availability.tables[1]);
    store.finish(list[1]);
    expect(store.selectedTable()?.id).toBe('t2');
    expect(store.actionError()).toContain('promenilo');
    expect(store.busy()).toBeFalse();
  });

  it('dvostruki klik šalje samo jedan zahtev', () => {
    // HTTP zahtev se šalje tek pri pretplati.
    let sent = 0;
    api.setStatus.and.returnValue(new Observable(() => void sent++));
    store.finish(list[1]);
    store.finish(list[1]);
    expect(sent).toBe(1);
  });

  it('lista razdvaja aktivne od prošlih i krije otkazane', () => {
    const { active, past } = splitByRelevance(list, NOW);
    expect(active.map((r) => r.id)).toEqual(['u toku', 'veceras', 'basta']);
    expect(past.map((r) => r.id)).toEqual(['prosla']);
  });
});
