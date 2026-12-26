import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  EMPTY,
  interval,
  map,
  Observable,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { PosApi } from '../../core/api/pos.api';
import { ReservationsApi } from '../../core/api/reservations.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  FloorZone,
  MenuItem,
  Order,
  OrderItem,
  PaymentMethod,
  PosState,
  StaffReservation,
  TableAvailability,
} from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { discounted } from './pos-view';

const REFRESH_MS = 60_000;
const EVENT_DEBOUNCE_MS = 100;

/** Zahtev se pravi tek kad dođe na red, iz tada važećeg stanja; null ga preskače. */
type Job = () => Observable<Order> | null;

/**
 * Stanje kase. Izmene idu serveru jedna po jedna, da brzo kucanje ne izgubi
 * nijedan dodir, a posle poslednje se učitava celo stanje.
 */
@Injectable()
export class PosStore {
  private readonly api = inject(PosApi);
  private readonly reservationsApi = inject(ReservationsApi);
  private readonly auth = inject(AuthStore);
  private readonly realtime = inject(RealtimeService);

  private readonly reload$ = new Subject<void>();
  private readonly event$ = new Subject<void>();
  private readonly queue: { job: Job; done?: (order: Order) => void }[] = [];
  private readonly pending = signal(0);
  private readonly selectedZoneId = signal<string | null>(null);
  private readonly selectedTableId = signal<string | null>(null);
  private readonly discounts = signal<ReadonlyMap<string, number>>(new Map());

  readonly restaurant = this.auth.user()?.restaurant ?? null;
  readonly isAdmin = this.auth.isAdmin;
  readonly connection = this.realtime.status;
  readonly state = signal<PosState | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal('');
  readonly busy = computed(() => this.pending() > 0);
  /** Sledeći dodir na slobodan sto prebacuje izabrani račun. */
  readonly transferring = signal(false);
  readonly checkingOut = signal(false);
  /** Upravo naplaćen račun, za štampu. */
  readonly paid = signal<Order | null>(null);

  readonly zones = computed(() => {
    const state = this.state();
    if (!state) return [];
    // Zona sa najmanjim brojem stola je prva, kao i na ostalim mapama.
    const order = state.tables.map(({ zoneId }) => zoneId);
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    return [...state.zones].sort((a, b) => rank(a.id) - rank(b.id));
  });
  readonly activeZone = computed<FloorZone | null>(() => {
    const zones = this.zones();
    return zones.find(({ id }) => id === this.selectedZoneId()) ?? zones[0] ?? null;
  });
  readonly tables = computed(() =>
    (this.state()?.tables ?? []).filter(({ zoneId }) => zoneId === this.activeZone()?.id),
  );
  readonly fixtures = computed(() =>
    (this.state()?.fixtures ?? []).filter(({ zoneId }) => zoneId === this.activeZone()?.id),
  );
  readonly amounts = computed(
    () => new Map((this.state()?.orders ?? []).map((o) => [o.tableId, o.totalRsd])),
  );

  readonly selectedTable = computed(
    () => this.state()?.tables.find(({ id }) => id === this.selectedTableId()) ?? null,
  );
  readonly order = computed(
    () => this.state()?.orders.find(({ tableId }) => tableId === this.selectedTableId()) ?? null,
  );
  /** Rezervacija koja čeka gosta za izabranim stolom. */
  readonly waiting = computed(
    () =>
      this.state()?.reservations.find(
        ({ tableId, status }) => tableId === this.selectedTableId() && status === 'CONFIRMED',
      ) ?? null,
  );
  readonly discount = computed(() => this.discounts().get(this.order()?.id ?? '') ?? 0);
  readonly total = computed(() => discounted(this.order()?.totalRsd ?? 0, this.discount()));

  constructor() {
    this.reload$
      .pipe(
        switchMap(() =>
          this.api.state().pipe(
            map((state) => ({ state, error: null })),
            catchError((error: unknown) => of({ state: null, error })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ state, error }) => {
        // Odgovor je stariji od izmena koje još čekaju; posle njih stiže nov.
        if (this.busy()) return;
        this.loadError.set(state ? null : errorMessage(error));
        if (state) this.state.set(state);
      });

    this.event$
      .pipe(debounceTime(EVENT_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe(() => this.refresh());
    // Rezervacije počinju i ističu i kada niko ništa ne menja.
    interval(REFRESH_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.refresh());
    if (this.restaurant) {
      this.realtime
        .watch(this.restaurant.id)
        .pipe(takeUntilDestroyed())
        .subscribe(() => this.event$.next());
    }
    this.refresh();
  }

  refresh(): void {
    if (!this.busy()) this.reload$.next();
  }

  selectZone(id: string): void {
    this.selectedZoneId.set(id);
  }

  /** Slobodan sto i sto sa gostom bez računa odmah dobijaju račun. */
  pickTable(table: TableAvailability): void {
    this.clearNotices();
    if (this.transferring()) {
      this.transferTo(table);
      return;
    }
    this.selectedTableId.set(table.id);
    const seatable = table.status === 'FREE' || table.status === 'OCCUPIED';
    if (seatable && !this.order()) {
      this.run(() => (this.hasOrder(table.id) ? null : this.api.open(table.id)));
    }
  }

  /** Gost sa rezervacijom je stigao: upisuje dolazak, pa otvara račun. */
  seatGuest({ id, tableId }: StaffReservation): void {
    this.clearNotices();
    this.run(() =>
      this.reservationsApi.setStatus(id, 'SEATED').pipe(switchMap(() => this.api.open(tableId))),
    );
  }

  addItem(item: MenuItem): void {
    const order = this.order();
    if (!order) return;
    this.clearNotices();
    this.run(() => this.api.addItem(order.id, item.id));
  }

  changeQuantity(order: Order, { id }: OrderItem, step: -1 | 1): void {
    this.clearNotices();
    this.run(() => {
      const current = this.find(order.id)?.items.find((item) => item.id === id);
      if (!current) return null;
      const quantity = current.quantity + step;
      return quantity < 1
        ? this.api.removeItem(order.id, id)
        : this.api.updateItem(order.id, id, { quantity });
    });
  }

  setNote(order: Order, { id }: OrderItem, note: string): void {
    this.clearNotices();
    this.run(() => this.api.updateItem(order.id, id, { note: note.trim() || null }));
  }

  removeItem(order: Order, { id }: OrderItem): void {
    this.clearNotices();
    this.run(() => this.api.removeItem(order.id, id));
  }

  setDiscount(percent: number): void {
    const order = this.order();
    if (!order) return;
    this.discounts.update((all) => new Map(all).set(order.id, percent));
  }

  startTransfer(): void {
    this.clearNotices();
    this.transferring.set(true);
  }

  stopTransfer(): void {
    this.transferring.set(false);
  }

  openCheckout(): void {
    this.clearNotices();
    this.paid.set(null);
    this.checkingOut.set(true);
  }

  closeCheckout(): void {
    this.checkingOut.set(false);
    this.error.set(null);
    if (this.paid()) this.selectedTableId.set(null);
    this.paid.set(null);
  }

  pay(paymentMethod: PaymentMethod): void {
    const order = this.order();
    if (!order || this.busy()) return;
    this.clearNotices();
    const request = {
      paymentMethod,
      discountPercent: this.discount(),
      expectedTotalRsd: this.total(),
    };
    this.run(
      () => this.api.close(order.id, request),
      (paid) => {
        this.paid.set(paid);
        this.message.set(`Sto ${paid.tableNumber} je naplaćen i slobodan.`);
      },
    );
  }

  cancelOrder(order: Order): void {
    this.clearNotices();
    this.run(
      () => this.api.cancel(order.id),
      () => {
        this.selectedTableId.set(null);
        this.message.set(`Račun za sto ${order.tableNumber} je poništen.`);
      },
    );
  }

  private transferTo(table: TableAvailability): void {
    const order = this.order();
    if (!order || table.id === order.tableId) {
      this.transferring.set(false);
      return;
    }
    if (table.status !== 'FREE') {
      this.error.set(`Sto ${table.tableNumber} nije slobodan. Izaberi zeleni sto.`);
      return;
    }
    this.run(
      () => this.api.transfer(order.id, table.id),
      (moved) => {
        this.transferring.set(false);
        this.selectedTableId.set(moved.tableId);
        this.message.set(`Račun je prebačen na sto ${moved.tableNumber}.`);
      },
    );
  }

  private run(job: Job, done?: (order: Order) => void): void {
    this.queue.push({ job, done });
    this.pending.update((count) => count + 1);
    if (this.queue.length === 1) this.next();
  }

  /** Zahtevi se ne prekidaju izlaskom sa stranice. */
  private next(): void {
    const entry = this.queue[0];
    if (!entry) {
      this.reload$.next();
      return;
    }
    let order: Order | null = null;
    (entry.job() ?? EMPTY).subscribe({
      next: (result) => (order = result),
      error: (error: unknown) => {
        this.error.set(errorMessage(error));
        this.finish();
      },
      complete: () => {
        if (order) {
          this.apply(order);
          entry.done?.(order);
        }
        this.finish();
      },
    });
  }

  private finish(): void {
    this.queue.shift();
    this.pending.update((count) => count - 1);
    this.next();
  }

  private find(orderId: string): Order | undefined {
    return this.state()?.orders.find(({ id }) => id === orderId);
  }

  private hasOrder(tableId: string): boolean {
    return this.state()?.orders.some((order) => order.tableId === tableId) ?? false;
  }

  private apply(order: Order): void {
    this.state.update((state) => {
      if (!state) return state;
      const others = state.orders.filter(({ id }) => id !== order.id);
      return { ...state, orders: order.status === 'OPEN' ? [...others, order] : others };
    });
  }

  private clearNotices(): void {
    this.error.set(null);
    this.message.set('');
  }
}
