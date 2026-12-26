import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { PosApi } from '../../core/api/pos.api';
import { ReservationsApi } from '../../core/api/reservations.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  MenuItem,
  Order,
  OrderItem,
  PosState,
  Reservation,
  StaffReservation,
  TableAvailability,
  TableStatus,
} from '../../core/models/api.models';
import { RealtimeMessage, RealtimeService } from '../../core/realtime/realtime.service';
import { discounted, searchMenu } from './pos-view';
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
const refused = () =>
  throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Odbijeno' } }));

describe('Prikaz kase', () => {
  it('zaokružuje popust na ceo dinar', () => {
    expect(discounted(540, 15)).toBe(459);
    expect(discounted(333, 10)).toBe(300);
    expect(discounted(335, 10)).toBe(302);
    expect(discounted(500, 100)).toBe(0);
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
  let messages: Subject<RealtimeMessage>;
  let isAdmin: boolean;
  let state: PosState;

  beforeEach(() => {
    isAdmin = false;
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
      'cancel',
    ]);
    api.state.and.callFake(() => of(state));
    reservations = jasmine.createSpyObj<ReservationsApi>('ReservationsApi', ['setStatus']);
    TestBed.configureTestingModule({
      providers: [
        PosStore,
        { provide: PosApi, useValue: api },
        { provide: ReservationsApi, useValue: reservations },
        {
          provide: AuthStore,
          useValue: {
            user: () => ({ restaurant: { id: 'v1', name: 'Kafe Trg' } }),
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
      expect(api.open.calls.allArgs()).toEqual([['t1']]);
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
      expect(api.transfer).toHaveBeenCalledOnceWith('o2', 't1');
      expect(store.transferring()).toBeFalse();
      expect(store.selectedTable()?.tableNumber).toBe(1);
      expect(api.open).not.toHaveBeenCalled();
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
