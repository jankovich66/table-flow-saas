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
  tap,
} from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { PosApi } from '../../core/api/pos.api';
import { ReservationsApi } from '../../core/api/reservations.api';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  FloorZone,
  MenuItem,
  Order,
  OrderItem,
  PaymentMethod,
  PosState,
  SplitPayRequest,
  SplitPayResult,
  StaffReservation,
  TableAvailability,
} from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ClockService } from '../../core/time/clock.service';
import { formatLongDate, formatTime, toSelection } from '../../core/time/slot';
import {
  ALERT_MINUTES,
  discounted,
  EARLY_MINUTES,
  GUARD_MINUTES,
  minutesUntil,
  nextReservation,
  people,
  shortName,
  suggestTable,
  UNSERVED_MINUTES,
} from './pos-view';

const REFRESH_MS = 60_000;
const EVENT_DEBOUNCE_MS = 100;

/** Zahtev se pravi tek kad dođe na red, iz tada važećeg stanja; null ga preskače. */
type Job<T> = () => Observable<T> | null;

/** Izabran sto uskoro čeka gosta sa rezervacijom. */
interface Prompt {
  table: TableAvailability;
  reservation: StaffReservation;
  action: 'open' | 'transfer';
}

/**
 * Stanje kase. Izmene idu serveru jedna po jedna, da brzo kucanje ne izgubi
 * nijedan dodir, a posle poslednje se učitava celo stanje.
 */
@Injectable()
export class PosStore {
  private readonly api = inject(PosApi);
  private readonly reservationsApi = inject(ReservationsApi);
  private readonly restaurantsApi = inject(RestaurantsApi);
  private readonly clock = inject(ClockService);
  private readonly auth = inject(AuthStore);
  private readonly realtime = inject(RealtimeService);

  private readonly reload$ = new Subject<void>();
  private readonly event$ = new Subject<void>();
  private readonly slot$ = new Subject<void>();
  private readonly queue: Job<unknown>[] = [];
  private readonly pending = signal(0);
  private readonly selectedZoneId = signal<string | null>(null);
  private readonly selectedTableId = signal<string | null>(null);
  private readonly discounts = signal<ReadonlyMap<string, number>>(new Map());

  readonly restaurant = this.auth.user()?.restaurant ?? null;
  readonly isAdmin = this.auth.isAdmin;
  /** Ko trenutno kuca; menja se PIN-om bez odjavljivanja kase. */
  readonly operator = computed(() => shortName(this.auth.user()?.name ?? ''));
  readonly switching = signal(false);
  readonly connection = this.realtime.status;
  readonly state = signal<PosState | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal('');
  readonly busy = computed(() => this.pending() > 0);
  /** Sledeći dodir na slobodan sto prebacuje izabrani račun. */
  readonly transferring = signal(false);
  /** Rezervacija koja se seli; mapa tada prikazuje stolove u njenom terminu. */
  readonly moving = signal<StaffReservation | null>(null);
  readonly slotTables = signal<TableAvailability[] | null>(null);
  private readonly prompt = signal<Prompt | null>(null);
  readonly checkingOut = signal(false);
  readonly splitting = signal(false);
  /** Upravo naplaćen deo podeljenog računa. */
  readonly splitPaid = signal<SplitPayResult | null>(null);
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
    ((this.moving() && this.slotTables()) || (this.state()?.tables ?? [])).filter(
      ({ zoneId }) => zoneId === this.activeZone()?.id,
    ),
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
  /** Rezervacija nađena po kodu, dok konobar ne izabere nešto drugo. */
  private readonly found = signal<StaffReservation | null>(null);
  /** Rezervacija koja čeka gosta za izabranim stolom. */
  readonly waiting = computed(() => {
    const table = this.selectedTable();
    // Za stolom je još prethodni gost; o rezervaciji tada govori upozorenje.
    if (!table || table.status === 'OCCUPIED') return null;
    const found = this.found();
    if (found?.tableId === table.id && found.status !== 'SEATED') return found;
    return (
      this.state()?.reservations.find(
        ({ tableId, status }) => tableId === table.id && status === 'CONFIRMED',
      ) ?? null
    );
  });
  /** Od kada može da se upiše dolazak gosta koji je poranio; null ako već može. */
  readonly tooEarlyUntil = computed(() => {
    const waiting = this.waiting();
    if (!waiting || minutesUntil(waiting.startTime, this.clock.now()) <= EARLY_MINUTES) return null;
    return new Date(Date.parse(waiting.startTime) - EARLY_MINUTES * 60_000).toISOString();
  });
  /** Gost koji sedi za izabranim stolom i sam je potvrdio dolazak. */
  readonly arrivedByQr = computed(
    () =>
      this.state()?.reservations.find(
        ({ tableId, status, checkInMethod }) =>
          tableId === this.selectedTableId() && status === 'SEATED' && checkInMethod === 'QR',
      ) ?? null,
  );
  /** Gosti koji su preko QR-a javili da su stigli, a niko im nije otvorio račun. */
  readonly unserved = computed<StaffReservation[]>(
    () => {
      const now = this.clock.now();
      return (this.state()?.reservations ?? []).filter(
        ({ tableId, status, checkInMethod, checkedInAt }) =>
          status === 'SEATED' &&
          checkInMethod === 'QR' &&
          !!checkedInAt &&
          minutesUntil(checkedInAt, now) <= -UNSERVED_MINUTES &&
          !this.hasOrder(tableId),
      );
    },
    { equal: (a, b) => a.length === b.length && a.every((guest, i) => guest === b[i]) },
  );
  /** Zauzeti stolovi na koje uskoro dolazi drugi gost, po ID-ju stola. */
  readonly alerts = computed<ReadonlyMap<string, StaffReservation>>(
    () => {
      const state = this.state();
      const now = this.clock.now();
      const alerts = new Map<string, StaffReservation>();
      for (const { id, status } of state?.tables ?? []) {
        if (status !== 'OCCUPIED' && !this.hasOrder(id)) continue;
        const next = nextReservation(state!.upcoming, id, now, ALERT_MINUTES);
        if (next) alerts.set(id, next);
      }
      return alerts;
    },
    {
      // Sat otkucava svake sekunde, a mapa se crta samo kada se nešto promeni.
      equal: (a, b) => a.size === b.size && [...a].every(([id, next]) => b.get(id) === next),
    },
  );
  readonly alertTimes = computed(
    () => new Map([...this.alerts()].map(([id, { startTime }]) => [id, formatTime(startTime)])),
  );
  /** Upozorenja koja se ne vide na prikazanoj zoni. */
  readonly alertsElsewhere = computed(() =>
    (this.state()?.tables ?? []).filter(
      ({ id, zoneId }) => this.alerts().has(id) && zoneId !== this.activeZone()?.id,
    ),
  );
  readonly alert = computed(() => this.alerts().get(this.selectedTableId() ?? '') ?? null);
  readonly guard = computed(() => {
    const prompt = this.prompt();
    const state = this.state();
    if (!prompt || !state) return null;
    const now = this.clock.now();
    const left = minutesUntil(prompt.reservation.startTime, now);
    const blocked = left < ALERT_MINUTES;
    return {
      ...prompt,
      minutes: Math.max(0, Math.floor(left)),
      blocked,
      suggestion: blocked ? this.suggest(state, prompt, now) : null,
    };
  });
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
        if (!state) return;
        this.state.set(state);
        this.checkMoving(state);
        this.checkFound(state);
      });

    this.slot$
      .pipe(
        switchMap(() => {
          const reservation = this.moving();
          return reservation && this.restaurant
            ? this.loadSlot(this.restaurant.slug, reservation)
            : EMPTY;
        }),
        takeUntilDestroyed(),
      )
      .subscribe((tables) => {
        if (this.moving()) this.slotTables.set(tables);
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
    this.found.set(null);
    if (this.transferring()) {
      this.transferTo(table);
      return;
    }
    const moving = this.moving();
    if (moving) {
      this.moveTo(moving, table);
      return;
    }
    this.selectTable(table);
    if (this.order()) return;
    if (table.status === 'FREE') this.guarded(table, 'open');
    // Uz upozorenje konobar prvo bira šta će sa gostom.
    else if (table.status === 'OCCUPIED' && !this.alert()) this.openBill(table);
  }

  /** Račun za goste koji već sede, ili posle potvrde zbog rezervacije. */
  openBill(table: TableAvailability, acknowledgedReservationId?: string): void {
    this.clearNotices();
    this.runOrder(() =>
      this.hasOrder(table.id) ? null : this.api.open(table.id, acknowledgedReservationId),
    );
  }

  /** Sto sa upozorenjem iz druge zone. */
  showTable(table: TableAvailability): void {
    this.clearNotices();
    this.found.set(null);
    this.selectTable(table);
  }

  showTableOf({ tableId }: StaffReservation): void {
    const table = this.state()?.tables.find(({ id }) => id === tableId);
    if (table) this.showTable(table);
  }

  /** Prikazuje rezervaciju po kodu; dolazak se upisuje tek dugmetom uz nju. */
  findByCode(code: string): void {
    this.clearNotices();
    this.cancelModes();
    this.run(
      () => this.reservationsApi.findByCode(code),
      (found) => {
        this.showTableOf(found);
        this.found.set(found);
        this.message.set(this.describe(found));
      },
    );
  }

  private describe({ status, startTime, tableNumber, tableId, guestName }: StaffReservation) {
    if (status === 'SEATED') return `${guestName ?? 'Gost'} je već za stolom ${tableNumber}.`;
    const isToday = toSelection(startTime).date === toSelection(new Date(this.clock.now())).date;
    const day = isToday ? '' : `${formatLongDate(startTime)} `;
    const summary = `${guestName ?? 'Gost'}: sto ${tableNumber}, ${day}u ${formatTime(startTime)}.`;
    return this.hasOrder(tableId) ? `${summary} Prethodni gost još ima otvoren račun.` : summary;
  }

  acceptGuard(): void {
    const guard = this.guard();
    this.prompt.set(null);
    if (!guard || guard.blocked) return;
    if (guard.action === 'open') this.openBill(guard.table, guard.reservation.id);
    else this.transfer(guard.table, guard.reservation.id);
  }

  acceptSuggestion(table: TableAvailability): void {
    this.prompt.set(null);
    this.selectedZoneId.set(table.zoneId);
    this.pickTable(table);
  }

  closeGuard(): void {
    this.prompt.set(null);
  }

  /** Gost sa rezervacijom je stigao: upisuje dolazak, pa otvara račun. */
  seatGuest({ id, tableId }: StaffReservation): void {
    this.clearNotices();
    this.runOrder(
      () =>
        this.reservationsApi.setStatus(id, 'SEATED').pipe(switchMap(() => this.api.open(tableId))),
      () => this.found.set(null),
    );
  }

  addItem(item: MenuItem): void {
    const order = this.order();
    if (!order) return;
    this.clearNotices();
    this.runOrder(() => this.api.addItem(order.id, item.id));
  }

  changeQuantity(order: Order, { id }: OrderItem, step: -1 | 1): void {
    this.clearNotices();
    this.runOrder(() => {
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
    this.runOrder(() => this.api.updateItem(order.id, id, { note: note.trim() || null }));
  }

  removeItem(order: Order, { id }: OrderItem): void {
    this.clearNotices();
    this.runOrder(() => this.api.removeItem(order.id, id));
  }

  setDiscount(percent: number): void {
    const order = this.order();
    if (!order) return;
    this.discounts.update((all) => new Map(all).set(order.id, percent));
  }

  startTransfer(): void {
    this.clearNotices();
    this.stopMoving();
    this.transferring.set(true);
  }

  stopTransfer(): void {
    this.transferring.set(false);
  }

  startMoving(reservation: StaffReservation): void {
    this.clearNotices();
    this.transferring.set(false);
    this.slotTables.set(null);
    this.moving.set(reservation);
    this.slot$.next();
  }

  stopMoving(): void {
    this.moving.set(null);
    this.slotTables.set(null);
  }

  /** Gost odlazi bez računa; prazan račun se usput poništava. */
  freeTable(): void {
    const table = this.selectedTable();
    const order = this.order();
    if (!table || (order && order.items.length > 0)) return;
    this.clearNotices();
    if (order) this.runOrder(() => this.api.cancel(order.id));
    this.run(
      () =>
        // Poništavanje računa možda je već oslobodilo sto, pa se gleda sveže stanje.
        this.api.state().pipe(
          switchMap(({ reservations }) => {
            const guest = reservations.find(
              ({ tableId, status }) =>
                tableId === table.id && (status === 'SEATED' || status === 'WALK_IN'),
            );
            return guest ? this.reservationsApi.setStatus(guest.id, 'COMPLETED') : of(null);
          }),
        ),
      () => {
        this.selectedTableId.set(null);
        this.message.set(`Sto ${table.tableNumber} je oslobođen.`);
      },
    );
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
    this.runOrder(
      () => this.api.close(order.id, request),
      (paid) => {
        this.paid.set(paid);
        this.message.set(`Sto ${paid.tableNumber} je naplaćen i slobodan.`);
      },
    );
  }

  openSplit(): void {
    this.clearNotices();
    this.splitPaid.set(null);
    this.splitting.set(true);
  }

  closeSplit(): void {
    this.splitting.set(false);
    this.error.set(null);
    if (this.splitPaid()?.remaining === null) this.selectedTableId.set(null);
    this.splitPaid.set(null);
  }

  /** Sledeći gost za istim stolom plaća svoj deo. */
  nextGuest(): void {
    this.splitPaid.set(null);
  }

  splitPay(request: Omit<SplitPayRequest, 'expectedOrderTotalRsd'>): void {
    const order = this.order();
    if (!order || this.busy()) return;
    this.clearNotices();
    this.run(
      () => this.api.splitPay(order.id, { ...request, expectedOrderTotalRsd: order.totalRsd }),
      (result) => {
        this.splitPaid.set(result);
        // Kad ostatka nema, naplaćen je sam račun stola i nestaje sa mape.
        this.apply(result.remaining ?? result.paid);
        this.message.set(
          result.remaining
            ? `Naplaćen je deo računa za sto ${order.tableNumber}.`
            : `Sto ${order.tableNumber} je naplaćen i slobodan.`,
        );
      },
    );
  }

  startSwitching(): void {
    this.clearNotices();
    this.switching.set(true);
  }

  stopSwitching(): void {
    this.switching.set(false);
  }

  /** Započete izmene se prvo završe, da se ne upišu na sledećeg radnika. */
  switchOperator(pin: string) {
    return this.auth.switchOperator(pin).pipe(
      tap(() => {
        this.switching.set(false);
        this.cancelModes();
        this.message.set(`Kasu sada koristi ${this.operator()}`);
      }),
    );
  }

  private cancelModes(): void {
    this.transferring.set(false);
    this.stopMoving();
  }

  cancelOrder(order: Order): void {
    this.clearNotices();
    this.runOrder(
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
    this.guarded(table, 'transfer');
  }

  private transfer(table: TableAvailability, acknowledgedReservationId?: string): void {
    const order = this.order();
    if (!order) return;
    this.runOrder(
      () => this.api.transfer(order.id, table.id, acknowledgedReservationId),
      (moved) => {
        this.transferring.set(false);
        this.selectedTableId.set(moved.tableId);
        this.message.set(`Račun je prebačen na sto ${moved.tableNumber}.`);
      },
    );
  }

  /** Bira sto; ako uskoro čeka gosta sa rezervacijom, prvo traži potvrdu. */
  private guarded(table: TableAvailability, action: Prompt['action']): void {
    const upcoming = this.state()?.upcoming ?? [];
    const next = nextReservation(upcoming, table.id, this.clock.now(), GUARD_MINUTES);
    if (next) this.prompt.set({ table, reservation: next, action });
    else if (action === 'open') this.openBill(table);
    else this.transfer(table);
  }

  private moveTo(reservation: StaffReservation, table: TableAvailability): void {
    // Dok se ne učita termin rezervacije, boje stolova važe za sada.
    if (!this.slotTables()) return;
    if (table.id === reservation.tableId) {
      this.stopMoving();
      return;
    }
    if (table.status !== 'FREE' || table.capacity < reservation.guestCount) {
      this.error.set(
        table.status === 'FREE'
          ? `Sto ${table.tableNumber} je premali za rezervaciju (${people(reservation.guestCount)}).`
          : `Sto ${table.tableNumber} nije slobodan u terminu rezervacije.`,
      );
      return;
    }
    this.run(
      () => this.reservationsApi.reassignTable(reservation.id, table.id),
      () => {
        this.stopMoving();
        this.message.set(
          `Rezervacija u ${formatTime(reservation.startTime)} je prebačena na sto ${table.tableNumber}.`,
        );
      },
    );
  }

  private loadSlot(slug: string, { startTime, endTime }: StaffReservation) {
    const minutes = Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60_000);
    return this.restaurantsApi.availability(slug, startTime, minutes).pipe(
      map(({ tables }) => tables),
      catchError((error: unknown) => {
        this.stopMoving();
        this.error.set(errorMessage(error));
        return EMPTY;
      }),
    );
  }

  /** Rezervacija koja se seli mogla je u međuvremenu da bude otkazana ili premeštena. */
  private checkMoving({ upcoming }: PosState): void {
    const moving = this.moving();
    if (!moving) return;
    if (upcoming.some(({ id, tableId }) => id === moving.id && tableId === moving.tableId)) {
      this.slot$.next();
      return;
    }
    this.stopMoving();
    this.error.set('Rezervacija je u međuvremenu promenjena.');
  }

  /** Sto je u međuvremenu oslobođen, ili je rezervacija otkazana ili premeštena. */
  private checkFound({ reservations }: PosState): void {
    const found = this.found();
    if (
      found?.status === 'CONFIRMED' &&
      minutesUntil(found.startTime, this.clock.now()) < EARLY_MINUTES &&
      !reservations.some(
        ({ id, tableId, status }) =>
          id === found.id && tableId === found.tableId && status === 'CONFIRMED',
      )
    ) {
      this.found.set(null);
    }
  }

  private selectTable(table: TableAvailability): void {
    this.selectedZoneId.set(table.zoneId);
    this.selectedTableId.set(table.id);
  }

  private suggest({ tables, upcoming }: PosState, { table, action }: Prompt, now: number) {
    const find = (guests: number) => suggestTable(tables, upcoming, table, guests, now);
    if (action === 'transfer') return find(this.guestCount());
    // Broj gostiju se ne zna, pa je izabrani sto najbolji pokazatelj.
    return find(table.capacity) ?? find(1);
  }

  private guestCount(): number {
    const guestId = this.order()?.reservationId;
    return this.state()?.reservations.find(({ id }) => id === guestId)?.guestCount ?? 1;
  }

  private runOrder(job: Job<Order>, done?: (order: Order) => void): void {
    this.run(job, (order) => {
      this.apply(order);
      done?.(order);
    });
  }

  private run<T>(job: Job<T>, done: (result: T) => void): void {
    this.queue.push(() => job()?.pipe(tap(done)) ?? null);
    this.pending.update((count) => count + 1);
    if (this.queue.length === 1) this.next();
  }

  /** Zahtevi se ne prekidaju izlaskom sa stranice. */
  private next(): void {
    const job = this.queue[0];
    if (!job) {
      this.reload$.next();
      return;
    }
    (job() ?? EMPTY).subscribe({
      error: (error: unknown) => {
        this.error.set(errorMessage(error));
        this.finish();
      },
      complete: () => this.finish(),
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
