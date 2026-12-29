import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import {
  Reservation,
  RestaurantAvailability,
  TableStatusChangedEvent,
} from '../../core/models/api.models';
import { RealtimeMessage, RealtimeService } from '../../core/realtime/realtime.service';
import { ClockService } from '../../core/time/clock.service';
import { BookingStore } from './booking.store';
import { FloorPlanStore } from './floor-plan.store';

const NOW = Date.parse('2027-01-15T12:00:00Z');
const START = '2027-01-15T18:00:00.000Z';
const END = '2027-01-15T20:00:00.000Z';
const EXPIRES = '2027-01-15T12:05:00.000Z';

const availability: RestaurantAvailability = {
  restaurant: {
    id: 'r1',
    name: 'Test',
    slug: 'test',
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
  },
  posDelayed: false,
  startTime: START,
  endTime: END,
  zones: [{ id: 'z1', name: 'Glavna sala' }],
  fixtures: [],
  tables: [
    {
      id: 't1',
      zoneId: 'z1',
      tableNumber: 1,
      capacity: 4,
      shape: 'ROUND',
      x: 0,
      y: 0,
      width: 90,
      height: 90,
      rotation: 0,
      status: 'FREE',
      occupiedUntil: null,
      expiresAt: null,
    },
  ],
};
const held: Reservation = {
  id: 'res1',
  restaurantId: 'r1',
  tableId: 't1',
  startTime: START,
  endTime: END,
  guestCount: 2,
  guestName: null,
  guestPhone: null,
  status: 'HELD',
  expiresAt: EXPIRES,
};
const event: TableStatusChangedEvent = {
  restaurantId: 'r1',
  tableId: 't1',
  status: 'HELD',
  startTime: START,
  endTime: END,
  occupiedUntil: END,
  expiresAt: EXPIRES,
  reason: 'HOLD',
};

describe('Plan sale i rezervacija', () => {
  let http: HttpTestingController;
  let floor: FloorPlanStore;
  let booking: BookingStore;
  let messages: Subject<RealtimeMessage>;
  const now = signal(NOW);

  const isAvailability = (r: { url: string }) => r.url.endsWith('/availability');
  const answerAvailability = (data = availability) => {
    http
      .match(isAvailability)
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush(data));
    TestBed.tick();
  };
  const status = () => floor.tables()[0].status;

  function lockTable(): void {
    booking.lock(floor.tables()[0]);
    http.expectOne((r) => r.url.endsWith('/hold')).flush(held);
    TestBed.tick();
  }

  beforeEach(() => {
    sessionStorage.clear();
    now.set(NOW);
    messages = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ClockService, useValue: { now } },
        {
          provide: RealtimeService,
          useValue: { status: signal('online'), watch: () => messages },
        },
        FloorPlanStore,
        BookingStore,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    floor = TestBed.inject(FloorPlanStore);
    booking = TestBed.inject(BookingStore);
    floor.open('test', { date: '2027-01-15', time: '19:00' });
    answerAvailability();
  });

  describe('lokal bez rezervacija', () => {
    const liveData: RestaurantAvailability = {
      ...availability,
      restaurant: { ...availability.restaurant, venueType: 'CAFE', bookingMode: 'LIVE_ONLY' },
      startTime: '2027-01-15T12:00:00.000Z',
      endTime: '2027-01-15T12:15:00.000Z',
    };

    it('učitava sadašnje stanje umesto izabranog termina', () => {
      floor.refresh();
      answerAvailability(liveData);
      expect(floor.live()).toBeTrue();
      // Stari podaci su za termin, pa se ne prikazuju kao sadašnji.
      expect(floor.ready()).toBeFalse();

      const { params } = http.expectOne((r) => isAvailability(r)).request;
      expect(params.get('durationMinutes')).toBe('15');
      expect(Math.abs(Date.parse(params.get('dateTime')!) - Date.now())).toBeLessThan(5000);
    });

    it('svaki događaj osvežava salu, a sto ne može da se zaključa', () => {
      floor.refresh();
      answerAvailability(liveData);
      answerAvailability(liveData);
      expect(floor.ready()).toBeTrue();
      booking.lock(floor.tables()[0]);
      http.expectNone((r) => r.url.endsWith('/hold'));

      messages.next({ type: 'changed', event });
      answerAvailability({
        ...liveData,
        tables: [{ ...liveData.tables[0], status: 'OCCUPIED', occupiedUntil: END }],
      });
      expect(status()).toBe('OCCUPIED');
    });

    it('isključivanje rezervacija prekida započetu, uz objašnjenje', () => {
      lockTable();
      messages.next({ type: 'reload' });
      answerAvailability(liveData);
      expect(booking.active()).toBeFalse();
      expect(booking.lockError()).toContain('prestao da prima rezervacije');
      http.expectNone((r) => r.url.endsWith('/release'));
    });

    it('uključivanje rezervacija vraća izbor termina', () => {
      floor.refresh();
      answerAvailability(liveData);
      answerAvailability(liveData);
      messages.next({ type: 'reload' });
      answerAvailability();
      answerAvailability();
      expect(floor.live()).toBeFalse();
      expect(floor.ready()).toBeTrue();
      expect(floor.bookable()).toBeTrue();
    });
  });

  describe('radno vreme', () => {
    const slot = () => `${floor.slot().date} ${floor.slot().time}`;

    it('nagađan termin van radnog vremena prelazi na prvi moguć', () => {
      floor.slot.set({ date: '2027-01-15', time: '22:00' });
      floor.open('test');
      answerAvailability();
      expect(slot()).toBe('2027-01-16 09:00');
      expect(http.expectOne(isAvailability).request.params.get('dateTime')).toBe(
        '2027-01-16T08:00:00.000Z',
      );
    });

    it('promena datuma zadržava vreme ili bira najbliže', () => {
      floor.selectSlot({ time: '10:00', date: '2027-01-16' });
      expect(slot()).toBe('2027-01-16 10:00');
      // Danas je već 13:00.
      floor.selectSlot({ date: '2027-01-15' });
      expect(slot()).toBe('2027-01-15 13:00');
      expect(floor.times()?.at(-1)).toBe('21:00');
    });

    it('termin van radnog vremena ne može da se zaključa', () => {
      floor.slot.set({ date: '2027-01-15', time: '21:15' });
      floor.availability.set({ ...availability, startTime: '2027-01-15T20:15:00.000Z' });
      expect(floor.ready()).toBeTrue();
      expect(floor.bookable()).toBeFalse();
      booking.lock(floor.tables()[0]);
      http.expectNone((r) => r.url.endsWith('/hold'));
      expect(booking.active()).toBeFalse();
    });
  });

  describe('događaji uživo', () => {
    it('isti termin menja sto odmah, bez zahteva serveru', () => {
      messages.next({ type: 'changed', event });
      expect(status()).toBe('HELD');
      http.expectNone(isAvailability);
    });

    it('delimično preklapanje traži sveže stanje', () => {
      messages.next({
        type: 'changed',
        event: { ...event, status: 'FREE', startTime: '2027-01-15T19:00:00.000Z' },
      });
      expect(http.expectOne(isAvailability)).toBeTruthy();
    });

    it('drugi termin se ignoriše', () => {
      messages.next({
        type: 'changed',
        event: { ...event, startTime: END, endTime: '2027-01-15T22:00:00.000Z' },
      });
      expect(status()).toBe('FREE');
      http.expectNone(isAvailability);
    });

    it('ponovni ulazak u sobu osvežava stanje', () => {
      messages.next({ type: 'joined' });
      expect(http.expectOne(isAvailability)).toBeTruthy();
    });
  });

  it('stari stolovi nisu spremni za klik dok se učitava novi termin', () => {
    floor.selectSlot({ time: '20:00' });
    expect(floor.ready()).toBeFalse();
    booking.lock(floor.tables()[0]);
    http.expectNone((r) => r.url.endsWith('/hold'));
  });

  it('zaključava i potvrđuje sto', () => {
    lockTable();
    expect(booking.state().step).toBe('form');
    expect(booking.remainingMs()).toBe(300_000);

    const guest = { guestName: 'Ana', guestPhone: '060123456', guestCount: 3 };
    booking.confirm(guest);
    const request = http.expectOne((r) => r.url.endsWith('/res1/confirm'));
    expect(request.request.body).toEqual(guest);
    request.flush({ ...held, ...guest, status: 'CONFIRMED', expiresAt: null });

    expect(booking.state().step).toBe('confirmed');
    booking.close();
    http.expectNone((r) => r.url.endsWith('/release'));
  });

  it('409 pri zaključavanju javlja da je sto zauzet i osvežava mapu', () => {
    booking.lock(floor.tables()[0]);
    http
      .expectOne((r) => r.url.endsWith('/hold'))
      .flush({ message: 'x' }, { status: 409, statusText: 'Conflict' });
    expect(booking.state().step).toBe('idle');
    expect(booking.lockError()).toContain('upravo zauzet');
    http.expectOne(isAvailability);
  });

  it('zatvaranje panela otkazuje hold', () => {
    lockTable();
    booking.close();
    const request = http.expectOne((r) => r.url.endsWith('/res1/release'));
    expect(request.request.method).toBe('POST');
  });

  it('zatvaranje tokom zaključavanja oslobađa sto čim odgovor stigne', () => {
    booking.lock(floor.tables()[0]);
    booking.close();
    http.expectOne((r) => r.url.endsWith('/hold')).flush(held);
    http.expectOne((r) => r.url.endsWith('/release'));
    expect(booking.state().step).toBe('idle');
  });

  it('istek tajmera zatvara formu', () => {
    lockTable();
    now.set(Date.parse(EXPIRES));
    TestBed.tick();
    expect(booking.state().step).toBe('expired');
  });

  it('410 pri potvrdi prikazuje istek', () => {
    lockTable();
    booking.confirm({ guestName: 'Ana', guestPhone: '060123456', guestCount: 2 });
    http
      .expectOne((r) => r.url.endsWith('/confirm'))
      .flush({ message: 'x' }, { status: 410, statusText: 'Gone' });
    expect(booking.state().step).toBe('expired');
  });

  it('nastavlja sačuvanu rezervaciju samo ako je sto i dalje zaključan', () => {
    const save = () =>
      sessionStorage.setItem(
        'table-flow.hold',
        JSON.stringify({ slug: 'test', reservation: { ...held, expiresAt: future } }),
      );
    const future = new Date(Date.now() + 60_000).toISOString();
    const lockedTable = { ...availability.tables[0], status: 'HELD' as const, expiresAt: future };
    now.set(Date.now());

    save();
    expect(booking.readSaved('drugi')).toBeNull();
    expect(booking.readSaved('test')?.id).toBe('res1');
    TestBed.tick();
    expect(booking.state().step).toBe('idle');
    expect(sessionStorage.getItem('table-flow.hold')).toBeNull();

    floor.availability.set({ ...availability, tables: [lockedTable] });
    save();
    booking.readSaved('test');
    TestBed.tick();
    expect(booking.state().step).toBe('form');
  });
});
