import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { PosApi } from '../../core/api/pos.api';
import { ReservationsApi } from '../../core/api/reservations.api';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  MenuItem,
  Order,
  OrderItem,
  PosState,
  Reservation,
  RestaurantAvailability,
  StaffReservation,
  TableAvailability,
  TableStatus,
} from '../../core/models/api.models';
import { RealtimeMessage, RealtimeService } from '../../core/realtime/realtime.service';
import { formatTime } from '../../core/time/slot';
import { discounted, people, searchMenu, shortName, suggestTable } from './pos-view';
import { PosPage } from './pos.page';
import { PosStore } from './pos.store';

const coffee: MenuItem = {
  id: 'kafa',
  categoryId: 'c1',
  name: 'Espreso',
  priceRsd: 180,
  sku: 'ESP',
  isAvailable: true,
  trackStock: false,
  stockQuantity: null,
};
const tea: MenuItem = { ...coffee, id: 'caj', name: 'Čaj od nane', sku: null };
const beer: MenuItem = {
  ...coffee,
  id: 'pivo',
  categoryId: 'c2',
  name: 'Točeno pivo',
  sku: null,
  trackStock: true,
  stockQuantity: 0,
};
const menu = [
  { id: 'c1', name: 'Topli napici', sortOrder: 0, items: [coffee, tea] },
  { id: 'c2', name: 'Pivo', sortOrder: 1, items: [beer] },
];

const table = (tableNumber: number, status: TableStatus = 'FREE'): TableAvailability => ({
  id: `t${tableNumber}`,
  zoneId: 'z1',
  tableNumber,
  capacity: 4,
  shape: 'ROUND',
  x: tableNumber * 150,
  y: 50,
  width: 90,
  height: 90,
  rotation: 0,
  status,
  occupiedUntil: null,
  expiresAt: null,
});
const line = (quantity: number, changes: Partial<OrderItem> = {}): OrderItem => ({
  id: 'i1',
  menuItemId: 'kafa',
  itemNameSnapshot: 'Espreso',
  unitPriceRsd: 180,
  quantity,
  note: null,
  createdAt: '2026-12-26T10:00:00.000Z',
  ...changes,
});
const order = (
  tableNumber: number,
  items: OrderItem[] = [],
  changes: Partial<Order> = {},
): Order => ({
  id: `o${tableNumber}`,
  tableId: `t${tableNumber}`,
  tableNumber,
  reservationId: 'r1',
  status: 'OPEN',
  paymentMethod: null,
  discountPercent: 0,
  totalRsd: items.reduce((sum, item) => sum + item.quantity * item.unitPriceRsd, 0),
  note: null,
  openedAt: '2026-12-26T10:00:00.000Z',
  closedAt: null,
  openedBy: 'Mika',
  closedBy: null,
  items,
  ...changes,
});
const minutes = (count: number) => new Date(Date.now() + count * 60_000).toISOString();
const upcoming = (tableNumber: number, start: number, changes: Partial<StaffReservation> = {}) =>
  ({
    id: `u${tableNumber}`,
    tableId: `t${tableNumber}`,
    tableNumber,
    status: 'CONFIRMED',
    guestName: 'Ana',
    guestCount: 4,
    startTime: minutes(start),
    endTime: minutes(start + 90),
    ...changes,
  }) as StaffReservation;
const refused = () =>
  throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Odbijeno' } }));

describe('Prikaz kase', () => {
  it('zaokružuje popust na ceo dinar', () => {
    expect(discounted(540, 15)).toBe(459);
    expect(discounted(333, 10)).toBe(300);
    expect(discounted(335, 10)).toBe(302);
    expect(discounted(500, 100)).toBe(0);
  });

  it('skraćuje ime operatera', () => {
    expect(['Marko Kostić', 'Ana', ' Mika  Đurić Žikić '].map(shortName)).toEqual([
      'Marko K.',
      'Ana',
      'Mika Ž.',
    ]);
  });

  it('broji osobe', () => {
    expect([1, 3, 5, 12, 22].map(people)).toEqual([
      '1 osoba',
      '3 osobe',
      '5 osoba',
      '12 osoba',
      '22 osobe',
    ]);
  });

  it('predlaže slobodan sto bez skore rezervacije', () => {
    const near = table(1);
    const tables = [near, table(2), table(3), { ...table(4), capacity: 2 }, table(5, 'HELD')];
    const suggest = (guests: number) =>
      suggestTable(tables, [upcoming(2, 60)], near, guests, Date.now())?.tableNumber;
    expect(suggest(4)).toBe(3);
    expect(suggest(5)).toBeUndefined();
  });

  it('pretražuje ceo cenovnik i bez naših slova', () => {
    const names = (query: string) => searchMenu(menu, query).map(({ name }) => name);
    expect(names('caj')).toEqual(['Čaj od nane']);
    expect(names('PIVO toc')).toEqual(['Točeno pivo']);
    expect(names('esp')).toEqual(['Espreso']);
    expect(names('rakija')).toEqual([]);
  });
});

describe('POS kasa', () => {
  let api: jasmine.SpyObj<PosApi>;
  let reservations: jasmine.SpyObj<ReservationsApi>;
  let restaurants: jasmine.SpyObj<RestaurantsApi>;
  let messages: Subject<RealtimeMessage>;
  let isAdmin: boolean;
  let switchOperator: jasmine.Spy;
  let operatorName: ReturnType<typeof signal<string>>;
  let state: PosState;

  beforeEach(() => {
    isAdmin = false;
    switchOperator = jasmine.createSpy('switchOperator');
    operatorName = signal('Marko Kostić');
    messages = new Subject();
    state = {
      zones: [{ id: 'z1', name: 'Sala' }],
      fixtures: [],
      tables: [table(1), table(2, 'OCCUPIED'), table(3, 'RESERVED')],
      reservations: [
        {
          id: 'r3',
          tableId: 't3',
          tableNumber: 3,
          status: 'CONFIRMED',
          guestName: 'Ana',
          guestCount: 2,
          startTime: '2026-12-26T10:00:00.000Z',
          endTime: '2026-12-26T12:00:00.000Z',
        } as StaffReservation,
      ],
      upcoming: [],
      orders: [order(2, [line(2)])],
      menu,
    };
    api = jasmine.createSpyObj<PosApi>('PosApi', [
      'state',
      'open',
      'addItem',
      'updateItem',
      'removeItem',
      'transfer',
      'close',
      'splitPay',
      'cancel',
    ]);
    api.state.and.callFake(() => of(state));
    reservations = jasmine.createSpyObj<ReservationsApi>('ReservationsApi', [
      'setStatus',
      'reassignTable',
      'findByCode',
    ]);
    restaurants = jasmine.createSpyObj<RestaurantsApi>('RestaurantsApi', ['availability']);
    TestBed.configureTestingModule({
      providers: [
        PosStore,
        { provide: PosApi, useValue: api },
        { provide: ReservationsApi, useValue: reservations },
        { provide: RestaurantsApi, useValue: restaurants },
        {
          provide: AuthStore,
          useValue: {
            switchOperator,
            user: () => ({
              name: operatorName(),
              restaurant: { id: 'v1', name: 'Kafe Trg', slug: 'kafe-trg' },
            }),
            isAdmin: () => isAdmin,
          },
        },
        {
          provide: RealtimeService,
          useValue: { status: signal('online'), watch: () => messages },
        },
      ],
    });
  });

  describe('PosStore', () => {
    let store: PosStore;
    const pick = (number: number) =>
      store.pickTable(store.state()!.tables.find(({ tableNumber }) => tableNumber === number)!);

    beforeEach(() => (store = TestBed.inject(PosStore)));

    it('dodir na slobodan sto otvara račun, a na zauzet ga prikazuje', () => {
      api.open.and.returnValue(NEVER);
      pick(2);
      expect(store.order()?.id).toBe('o2');
      expect(api.open).not.toHaveBeenCalled();
      pick(1);
      pick(1);
      expect(api.open.calls.allArgs()).toEqual([['t1', undefined]]);
    });

    it('kod gosta prikazuje rezervaciju, a dolazak upisuje tek dugme', () => {
      const late = upcoming(1, -20, { status: 'NO_SHOW' });
      reservations.findByCode.and.returnValue(of(late));
      store.findByCode('4958');
      expect(store.selectedTable()?.id).toBe('t1');
      expect(store.waiting()).toBe(late);
      expect(store.tooEarlyUntil()).toBeNull();
      expect(reservations.setStatus).not.toHaveBeenCalled();
      expect(api.open).not.toHaveBeenCalled();

      reservations.setStatus.and.returnValue(of({} as Reservation));
      api.open.and.returnValue(of(order(1)));
      store.seatGuest(store.waiting()!);
      expect(reservations.setStatus).toHaveBeenCalledOnceWith(late.id, 'SEATED');
      expect(api.open).toHaveBeenCalledOnceWith('t1');
    });

    it('nađena rezervacija nestaje kada joj istekne rok', () => {
      const guest = upcoming(1, -14);
      state.reservations = [guest];
      reservations.findByCode.and.returnValue(of({ ...guest }));
      store.findByCode('4958');
      expect(store.waiting()?.id).toBe(guest.id);
      state = { ...state, reservations: [] };
      store.refresh();
      expect(store.waiting()).toBeNull();
    });

    it('po kodu javlja da je prerano i da prethodni gost nije platio', () => {
      reservations.findByCode.and.returnValue(of(upcoming(1, 60)));
      store.findByCode('4958');
      expect(store.tooEarlyUntil()).not.toBeNull();
      reservations.findByCode.and.returnValue(of(upcoming(2, -5)));
      store.findByCode('7391');
      expect(store.waiting()).toBeNull();
      expect(store.message()).toContain('otvoren račun');
      reservations.findByCode.and.returnValue(refused());
      store.findByCode('1000');
      expect(store.error()).toBe('Odbijeno');
    });

    it('opominje na goste koji su stigli preko QR-a, a nemaju račun', () => {
      const guest = (tableNumber: number, since: number, method: 'QR' | 'STAFF' = 'QR') =>
        upcoming(tableNumber, -30, {
          id: `q${tableNumber}-${since}-${method}`,
          status: 'SEATED',
          checkInMethod: method,
          checkedInAt: minutes(-since),
        });
      state.reservations = [guest(1, 11), guest(3, 9), guest(3, 20, 'STAFF'), guest(2, 30)];
      store.refresh();
      expect(store.unserved().map(({ tableNumber }) => tableNumber)).toEqual([1]);
      store.showTableOf(store.unserved()[0]);
      expect(store.selectedTable()?.id).toBe('t1');
      expect(store.arrivedByQr()?.tableNumber).toBe(1);
      expect(api.open).not.toHaveBeenCalled();
    });

    it('rezervisan sto otvara tek kada gost stigne', () => {
      pick(3);
      expect(api.open).not.toHaveBeenCalled();
      reservations.setStatus.and.returnValue(of({} as Reservation));
      api.open.and.returnValue(of(order(3)));
      store.seatGuest(store.waiting()!);
      expect(reservations.setStatus).toHaveBeenCalledOnceWith('r3', 'SEATED');
      expect(api.open).toHaveBeenCalledOnceWith('t3');
    });

    it('brze dodire šalje redom i računa od poslednjeg stanja', () => {
      const replies = [new Subject<Order>(), new Subject<Order>()];
      api.updateItem.and.returnValues(...replies);
      pick(2);
      const item = store.order()!.items[0];
      store.changeQuantity(store.order()!, item, 1);
      store.changeQuantity(store.order()!, item, 1);
      expect(api.updateItem).toHaveBeenCalledTimes(1);
      replies[0].next(order(2, [line(3)]));
      replies[0].complete();
      expect(api.updateItem.calls.allArgs().map(([, , changes]) => changes)).toEqual([
        { quantity: 3 },
        { quantity: 4 },
      ]);
    });

    it('minus na poslednjem komadu briše stavku', () => {
      api.removeItem.and.returnValue(NEVER);
      state.orders = [order(2, [line(1)])];
      store.refresh();
      pick(2);
      store.changeQuantity(store.order()!, store.order()!.items[0], -1);
      expect(api.removeItem).toHaveBeenCalledOnceWith('o2', 'i1');
    });

    it('odbijena izmena ne zaustavlja sledeće', () => {
      const fresh = order(2, [line(3)]);
      api.addItem.and.returnValues(refused(), of(fresh));
      pick(2);
      const loads = api.state.calls.count();
      store.addItem(coffee);
      expect(store.error()).toBe('Odbijeno');
      state.orders = [fresh];
      store.addItem(coffee);
      expect(store.order()?.totalRsd).toBe(540);
      expect(store.busy()).toBeFalse();
      expect(api.state.calls.count()).toBeGreaterThan(loads);
    });

    it('stariji odgovor ne vraća stavku dok izmene traju', () => {
      const slow = new Subject<PosState>();
      api.state.and.returnValue(slow);
      api.addItem.and.returnValue(NEVER);
      pick(2);
      store.refresh();
      store.addItem(coffee);
      slow.next({ ...state, orders: [] });
      expect(store.order()?.id).toBe('o2');
    });

    it('naplata šalje popust i iznos koji je radnik video', () => {
      const paid = order(2, [line(2)], { status: 'PAID', totalRsd: 324, paymentMethod: 'CARD' });
      api.close.and.callFake(() => {
        state = { ...state, orders: [], tables: [table(1), table(2), table(3)] };
        return of(paid);
      });
      pick(2);
      store.setDiscount(10);
      store.openCheckout();
      store.pay('CARD');
      expect(api.close).toHaveBeenCalledOnceWith('o2', {
        paymentMethod: 'CARD',
        discountPercent: 10,
        expectedTotalRsd: 324,
      });
      expect(store.paid()).toEqual(paid);
      expect(store.amounts().size).toBe(0);
      store.closeCheckout();
      expect(store.selectedTable()).toBeNull();
    });

    it('prebacuje samo na slobodan sto i prati račun', () => {
      api.transfer.and.callFake(() => {
        const moved = order(1, [line(2)], { id: 'o2' });
        state = { ...state, orders: [moved] };
        return of(moved);
      });
      pick(2);
      store.startTransfer();
      pick(3);
      expect(api.transfer).not.toHaveBeenCalled();
      expect(store.error()).toContain('nije slobodan');
      pick(1);
      expect(api.transfer).toHaveBeenCalledOnceWith('o2', 't1', undefined);
      expect(store.transferring()).toBeFalse();
      expect(store.selectedTable()?.tableNumber).toBe(1);
      expect(api.open).not.toHaveBeenCalled();
    });

    it('pred rezervaciju traži potvrdu i šalje je serveru', () => {
      state.upcoming = [upcoming(1, 90.5)];
      store.refresh();
      api.open.and.returnValue(NEVER);
      pick(1);
      expect(api.open).not.toHaveBeenCalled();
      expect(store.guard()).toEqual(jasmine.objectContaining({ minutes: 90, blocked: false }));
      store.closeGuard();
      expect(store.guard()).toBeNull();
      pick(1);
      store.acceptGuard();
      expect(api.open).toHaveBeenCalledOnceWith('t1', 'u1');
    });

    it('na manje od 20 minuta nudi samo drugi sto', () => {
      state.tables.push(table(4));
      state.upcoming = [upcoming(1, 19)];
      store.refresh();
      api.open.and.returnValue(NEVER);
      pick(1);
      const guard = store.guard()!;
      expect(guard.blocked).toBeTrue();
      store.acceptSuggestion(guard.suggestion!);
      expect(api.open).toHaveBeenCalledOnceWith('t4', undefined);
    });

    it('umesto velikog stola ne nudi manji ako ima dovoljno velikog', () => {
      const small = { ...table(4), x: 160, capacity: 2 };
      state.tables.push(small, table(5));
      state.upcoming = [upcoming(1, 19)];
      store.refresh();
      pick(1);
      expect(store.guard()!.suggestion?.tableNumber).toBe(5);
      state = { ...state, tables: [table(1), small] };
      store.refresh();
      expect(store.guard()!.suggestion?.tableNumber).toBe(4);
    });

    it('i prebacivanje računa pred rezervaciju traži potvrdu', () => {
      state.upcoming = [upcoming(1, 60)];
      store.refresh();
      api.transfer.and.returnValue(NEVER);
      pick(2);
      store.startTransfer();
      pick(1);
      expect(api.transfer).not.toHaveBeenCalled();
      store.acceptGuard();
      expect(api.transfer).toHaveBeenCalledOnceWith('o2', 't1', 'u1');
    });

    it('upozorava samo na zauzet sto, kada ostane manje od 20 minuta', () => {
      state.upcoming = [upcoming(1, 5), upcoming(2, 21)];
      store.refresh();
      expect(store.alerts().size).toBe(0);
      state = { ...state, upcoming: [upcoming(2, 19)] };
      store.refresh();
      expect([...store.alerts().keys()]).toEqual(['t2']);
      state = { ...state, upcoming: [upcoming(2, -10)] };
      store.refresh();
      expect(store.alerts().size).toBe(1);
    });

    it('gostu bez računa uz upozorenje ne otvara račun sam, a može da ga isprati', () => {
      state.orders = [];
      state.upcoming = [upcoming(2, 10)];
      state.reservations = [upcoming(2, -60, { id: 'gost', status: 'WALK_IN' })];
      store.refresh();
      state.reservations.push(state.upcoming[0]);
      pick(2);
      expect(api.open).not.toHaveBeenCalled();
      expect(store.waiting()).toBeNull();
      reservations.setStatus.and.returnValue(of({} as Reservation));
      store.freeTable();
      expect(reservations.setStatus).toHaveBeenCalledOnceWith('gost', 'COMPLETED');
      expect(store.message()).toContain('oslobođen');
    });

    it('prazan račun poništava, a već slobodan sto ne dira', () => {
      state.orders = [order(2)];
      state.upcoming = [upcoming(2, 10)];
      state.reservations = [];
      store.refresh();
      pick(2);
      api.cancel.and.returnValue(of(order(2, [], { status: 'CANCELLED' })));
      store.freeTable();
      expect(api.cancel).toHaveBeenCalledOnceWith('o2');
      expect(reservations.setStatus).not.toHaveBeenCalled();
      expect(store.error()).toBeNull();
    });

    it('seli rezervaciju po stanju stolova u njenom terminu', () => {
      const next = upcoming(2, 10);
      state.upcoming = [next];
      store.refresh();
      const slot = [
        table(1, 'RESERVED'),
        table(2, 'RESERVED'),
        table(3),
        { ...table(4), capacity: 2 },
      ];
      restaurants.availability.and.returnValue(of({ tables: slot } as RestaurantAvailability));
      reservations.reassignTable.and.returnValue(NEVER);
      const tap = (number: number) => store.pickTable(slot[number - 1]);

      store.startMoving(next);
      expect(restaurants.availability).toHaveBeenCalledOnceWith('kafe-trg', next.startTime, 90);
      expect(store.tables()).toEqual(slot);
      tap(1);
      expect(store.error()).toContain('nije slobodan');
      tap(4);
      expect(store.error()).toContain('premali');
      expect(reservations.reassignTable).not.toHaveBeenCalled();
      tap(3);
      expect(reservations.reassignTable).toHaveBeenCalledOnceWith('u2', 't3');
    });

    it('prekida seljenje rezervacije koja je u međuvremenu otkazana', () => {
      const next = upcoming(2, 10);
      state.upcoming = [next];
      store.refresh();
      restaurants.availability.and.returnValue(NEVER);
      store.startMoving(next);
      state.upcoming = [];
      store.refresh();
      expect(store.moving()).toBeNull();
      expect(store.error()).toContain('promenjena');
    });

    it('osvežava se kada druga kasa promeni račun', () => {
      jasmine.clock().withMock(() => {
        jasmine.clock().mockDate();
        const loads = api.state.calls.count();
        messages.next({ type: 'pos' });
        messages.next({ type: 'pos' });
        jasmine.clock().tick(150);
        expect(api.state.calls.count()).toBe(loads + 1);
      });
    });
  });

  describe('ekran', () => {
    let fixture: ComponentFixture<PosPage>;
    let root: HTMLElement;
    const button = (text: string) =>
      [...root.querySelectorAll('button')].find((candidate) =>
        candidate.textContent!.includes(text),
      );
    const click = (text: string) => {
      button(text)!.click();
      fixture.detectChanges();
    };
    const pickTable = (number: number) => {
      root
        .querySelector(`app-floor-map [aria-label^="Sto ${number},"]`)!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
    };

    function render() {
      fixture = TestBed.createComponent(PosPage);
      root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
    }

    it('na mapi prikazuje iznos otvorenog računa', () => {
      state.orders = [order(2, [line(1, { unitPriceRsd: 1450 })])];
      render();
      expect(root.querySelector('app-floor-map')!.textContent).toContain('1.450 RSD');
    });

    it('upozorenje stoji na mapi i na vrhu računa sa tri akcije', () => {
      state.upcoming = [upcoming(2, 10)];
      const time = formatTime(state.upcoming[0].startTime);
      render();
      expect(root.querySelector('app-floor-map')!.textContent).toContain(`Rez. u ${time}!`);
      pickTable(2);
      const alert = root.querySelector('app-order-panel [role=alert]')!.textContent!;
      for (const text of [
        `Rezervacija u ${time}!`,
        'Ana, 4 osobe',
        'Naplati i oslobodi sto',
        'Prebaci račun na drugi sto',
        'Prebaci rezervaciju na drugi sto',
      ]) {
        expect(alert).toContain(text);
      }
    });

    it('potvrda navodi gosta, vreme i preostale minute', () => {
      state.upcoming = [upcoming(1, 45.5)];
      const time = formatTime(state.upcoming[0].startTime);
      render();
      pickTable(1);
      const text = root.querySelector('app-reservation-guard')!.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain(`Ovaj sto ima rezervaciju u ${time} (Ana, 4 osobe).`);
      expect(text).toContain(
        `Walk-in gost može da ostane najduže do ${time} (još 45 min). Nastavi?`,
      );
    });

    it('ne kuca rasprodat artikal, ni bez izabranog stola', () => {
      render();
      expect(button('Espreso')!.disabled).toBeTrue();
      pickTable(2);
      expect(button('Espreso')!.disabled).toBeFalse();
      click('Pivo');
      expect(button('Točeno pivo')!.disabled).toBeTrue();
    });

    it('račun sa stavkama poništava samo administrator, uz potvrdu', () => {
      render();
      pickTable(2);
      expect(button('Poništi')).toBeUndefined();
      isAdmin = true;
      render();
      pickTable(2);
      api.cancel.and.returnValue(NEVER);
      click('Poništi');
      expect(api.cancel).not.toHaveBeenCalled();
      click('Da, poništi');
      expect(api.cancel).toHaveBeenCalledOnceWith('o2');
    });

    it('predračun nosi stavke, popust i oznaku da nije fiskalni', () => {
      render();
      pickTable(2);
      click('10%');
      click('Naplati i zatvori sto');
      const receipt = root.querySelector('app-receipt')!.textContent!;
      for (const text of ['Kafe Trg', 'Nije fiskalni račun', 'Espreso', '2 x 180', '324 RSD']) {
        expect(receipt).toContain(text);
      }
      expect(button('Potvrdi naplatu')!.disabled).toBeTrue();
    });

    it('podela računa šalje izabrane količine i ostavlja ostatak na stolu', () => {
      state.orders = [order(2, [line(2), line(1, { id: 'i2', itemNameSnapshot: 'Čaj' })])];
      render();
      pickTable(2);
      click('Podeli račun');
      expect(button('Naplati ovaj deo')!.disabled).toBeTrue();
      const more = root.querySelector<HTMLButtonElement>('[aria-label="Više: Espreso"]')!;
      more.click();
      fixture.detectChanges();
      const split = root.querySelector('app-split-bill')!;
      expect(split.textContent).toContain('Ostaje 360 RSD');
      split.querySelectorAll<HTMLInputElement>('input[type=radio]')[1].click();
      fixture.detectChanges();

      const rest = order(2, [line(1), line(1, { id: 'i2' })]);
      const paid = order(2, [line(1)], { id: 'deo', status: 'PAID', paymentMethod: 'CARD' });
      state = { ...state, orders: [rest] };
      api.splitPay.and.returnValue(of({ paid, remaining: rest }));
      click('Naplati ovaj deo');
      expect(api.splitPay).toHaveBeenCalledOnceWith('o2', {
        items: [{ orderItemId: 'i1', quantity: 1 }],
        paymentMethod: 'CARD',
        discountPercent: 0,
        expectedOrderTotalRsd: 540,
      });
      expect(split.textContent).toContain('ostaje još 360 RSD');

      click('Naplati sledećem gostu');
      for (const label of ['Sve: Espreso', 'Sve: Čaj']) {
        root.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
      }
      root.querySelectorAll<HTMLButtonElement>('[aria-label^="Sve: "]').forEach((b) => b.click());
      fixture.detectChanges();
      expect(split.textContent).toContain('Ovo je ceo račun');
    });

    it('jedan komad ne može da se podeli', () => {
      state.orders = [order(2, [line(1)])];
      render();
      pickTable(2);
      expect(button('Podeli račun')!.disabled).toBeTrue();
    });

    it('PIN prebacuje operatera, a pogrešan se briše', () => {
      render();
      expect(root.textContent).toContain('Operater: Marko K.');
      click('Promeni radnika (PIN)');
      const dialog = root.querySelector('app-pin-pad dialog')!;
      const type = (digits: string) => {
        for (const key of digits)
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
      };
      switchOperator.and.returnValue(refused());
      type('1234');
      fixture.detectChanges();
      expect(switchOperator).toHaveBeenCalledOnceWith('1234');
      expect(dialog.textContent).toContain('Odbijeno');
      expect(dialog.querySelector('[role=img]')!.getAttribute('aria-label')).toContain(': 0 od');

      switchOperator.and.callFake(() => {
        operatorName.set('Ana Babić');
        return of({});
      });
      type('4321');
      fixture.detectChanges();
      expect(root.querySelector('app-pin-pad')).toBeNull();
      expect(root.textContent).toContain('Operater: Ana B.');
    });

    it('štampa kopiju samo predračuna i posle je uklanja', () => {
      const print = spyOn(window, 'print').and.callFake(() => {
        expect(document.querySelectorAll('.print-sheet app-receipt').length).toBe(1);
        expect(document.head.textContent).toContain('size: 80mm');
      });
      render();
      pickTable(2);
      click('Naplati i zatvori sto');
      click('Štampaj predračun');
      expect(print).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event('afterprint'));
      expect(document.querySelector('.print-sheet')).toBeNull();
      expect(document.body.classList).not.toContain('printing-sheet');
    });
  });
});
