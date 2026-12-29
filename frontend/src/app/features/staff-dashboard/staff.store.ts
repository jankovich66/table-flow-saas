import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  filter,
  forkJoin,
  interval,
  map,
  Observable,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { ReservationsApi } from '../../core/api/reservations.api';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import { AuthStore } from '../../core/auth/auth.store';
import {
  Reservation,
  RestaurantAvailability,
  StaffReservation,
  StaffRestaurant,
  TableAvailability,
} from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ClockService } from '../../core/time/clock.service';
import { closingAfter } from '../../core/time/opening-hours';
import { formatLongDate, formatTime, toSelection } from '../../core/time/slot';
import {
  CURRENT_WINDOW_MINUTES,
  currentFor,
  followingFor,
  nextFor,
  splitByRelevance,
} from './reservation-view';

const REFRESH_MS = 60_000;
const EVENT_DEBOUNCE_MS = 100;
const EXPIRY_REFRESH_MS = 5_000;

interface Selection {
  tableId: string;
  /** Postavljeno kada je red izabran iz liste; inače važi trenutno stanje stola. */
  reservationId: string | null;
}

/** Trenutno stanje sale i današnje rezervacije za prijavljenog radnika. */
@Injectable()
export class StaffStore {
  private readonly restaurantsApi = inject(RestaurantsApi);
  private readonly reservationsApi = inject(ReservationsApi);
  private readonly clock = inject(ClockService);
  private readonly realtime = inject(RealtimeService);

  private readonly reload$ = new Subject<StaffRestaurant>();
  private readonly event$ = new Subject<void>();
  private readonly selectedZoneId = signal<string | null>(null);
  private readonly selection = signal<Selection | null>(null);
  private lastExpiryRefresh = 0;

  readonly restaurant = inject(AuthStore).user()?.restaurant ?? null;
  readonly availability = signal<RestaurantAvailability | null>(null);
  readonly reservations = signal<StaffReservation[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly codeError = signal<string | null>(null);
  /** Potvrda poslednje akcije. */
  readonly message = signal<string | null>(null);
  readonly connection = this.realtime.status;

  readonly zones = computed(() => {
    const loaded = this.availability();
    if (!loaded) return [];
    const order = loaded.tables.map((t) => t.zoneId);
    return [...loaded.zones].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
  readonly activeZoneId = computed(() => {
    const zones = this.zones();
    const selected = this.selectedZoneId();
    return zones.some((z) => z.id === selected) ? selected : (zones[0]?.id ?? null);
  });
  readonly tables = computed(() =>
    (this.availability()?.tables ?? []).filter((t) => t.zoneId === this.activeZoneId()),
  );
  readonly fixtures = computed(() =>
    (this.availability()?.fixtures ?? []).filter((f) => f.zoneId === this.activeZoneId()),
  );
  readonly freeCount = computed(
    () => (this.availability()?.tables ?? []).filter((t) => t.status === 'FREE').length,
  );
  readonly groups = computed(() => splitByRelevance(this.reservations(), this.clock.now()));

  readonly selectedTable = computed<TableAvailability | null>(() => {
    const tableId = this.selection()?.tableId;
    return this.availability()?.tables.find((t) => t.id === tableId) ?? null;
  });
  readonly selectedReservation = computed(() => {
    const selection = this.selection();
    if (!selection) return null;
    return selection.reservationId
      ? (this.reservations().find((r) => r.id === selection.reservationId) ?? null)
      : currentFor(this.reservations(), selection.tableId, this.clock.now());
  });
  readonly nextReservation = computed(() => {
    const table = this.selectedTable();
    return table && nextFor(this.reservations(), table.id, this.clock.now());
  });

  /** Rezervacija koja ograničava produženje izabrane. */
  readonly followingReservation = computed(() => {
    const reservation = this.selectedReservation();
    return reservation && followingFor(this.reservations(), reservation);
  });

  readonly hours = computed(() => this.availability()?.restaurant ?? null);
  /** Zatvaranje koje ograničava produženje izabrane rezervacije. */
  readonly closesAt = computed(() => {
    const reservation = this.selectedReservation();
    const hours = this.hours();
    if (!reservation || !hours) return null;
    return closingAfter(hours, new Date(reservation.startTime))?.toISOString() ?? null;
  });

  constructor() {
    this.reload$
      .pipe(
        switchMap((restaurant) => {
          const now = new Date();
          return forkJoin({
            availability: this.restaurantsApi.availability(
              restaurant.slug,
              now.toISOString(),
              CURRENT_WINDOW_MINUTES,
            ),
            reservations: this.reservationsApi.listForDay(toSelection(now).date),
          }).pipe(
            map((data) => ({ data, error: null })),
            catchError((error: unknown) => of({ data: null, error })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ data, error }) => {
        this.loadError.set(data ? null : errorMessage(error));
        if (!data) return;
        this.availability.set(data.availability);
        this.reservations.set(data.reservations);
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
        .pipe(
          filter(({ type }) => type !== 'pos'),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.event$.next());
    }

    effect(() => {
      const now = this.clock.now();
      const expired = this.availability()?.tables.some(
        (t) => t.status === 'HELD' && t.expiresAt && Date.parse(t.expiresAt) <= now,
      );
      if (expired && now - this.lastExpiryRefresh >= EXPIRY_REFRESH_MS) {
        this.lastExpiryRefresh = now;
        untracked(() => this.refresh());
      }
    });

    this.refresh();
  }

  refresh(): void {
    if (this.restaurant) this.reload$.next(this.restaurant);
  }

  selectZone(zoneId: string): void {
    this.selectedZoneId.set(zoneId);
  }

  selectTable(table: TableAvailability): void {
    this.select({ tableId: table.id, reservationId: null });
  }

  selectReservation(reservation: StaffReservation): void {
    const zoneId = this.availability()?.tables.find((t) => t.id === reservation.tableId)?.zoneId;
    if (zoneId) this.selectZone(zoneId);
    this.select({ tableId: reservation.tableId, reservationId: reservation.id });
  }

  /** Otvara rezervaciju po kodu; dolazak se upisuje tek dugmetom u panelu. */
  findByCode(code: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.codeError.set(null);
    this.reservationsApi.findByCode(code).subscribe({
      next: (found) => {
        this.busy.set(false);
        const today = toSelection(new Date(this.clock.now())).date;
        const { date } = toSelection(found.startTime);
        if (date > today) {
          this.message.set(
            `Rezervacija je za ${formatLongDate(found.startTime)} u ${formatTime(found.startTime)}, sto ${found.tableNumber}.`,
          );
          return;
        }
        // Lista je možda učitana pre nego što je rezervacija napravljena.
        this.reservations.update((all) => [...all.filter(({ id }) => id !== found.id), found]);
        this.selectReservation(found);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.codeError.set(errorMessage(error));
      },
    });
  }

  closePanel(): void {
    this.selection.set(null);
    this.actionError.set(null);
  }

  seatWalkIn(table: TableAvailability, guestCount: number, durationMinutes: number): void {
    if (!this.restaurant) return;
    this.run(
      this.reservationsApi.walkIn({
        restaurantId: this.restaurant.id,
        tableId: table.id,
        guestCount,
        durationMinutes,
      }),
      `Sto ${table.tableNumber} je zauzet.`,
    );
  }

  checkIn(reservation: StaffReservation): void {
    this.run(
      this.reservationsApi.setStatus(reservation.id, 'SEATED'),
      `Gost je za stolom ${reservation.tableNumber}.`,
    );
  }

  noShow(reservation: StaffReservation): void {
    this.run(
      this.reservationsApi.setStatus(reservation.id, 'NO_SHOW'),
      `Gost se nije pojavio. Sto ${reservation.tableNumber} je slobodan.`,
    );
  }

  extend(reservation: StaffReservation, minutes: 30 | 60): void {
    this.run(
      this.reservationsApi.extend(reservation.id, minutes),
      ({ endTime }) => `Sto ${reservation.tableNumber} je produžen do ${formatTime(endTime)}.`,
    );
  }

  finish(reservation: StaffReservation): void {
    this.run(
      this.reservationsApi.setStatus(reservation.id, 'COMPLETED'),
      `Sto ${reservation.tableNumber} je oslobođen.`,
    );
  }

  cancel(reservation: StaffReservation): void {
    this.run(
      this.reservationsApi.setStatus(reservation.id, 'CANCELLED'),
      reservation.status === 'HELD'
        ? `Sto ${reservation.tableNumber} je otključan.`
        : `Rezervacija za sto ${reservation.tableNumber} je otkazana.`,
    );
  }

  private select(selection: Selection): void {
    if (this.busy()) return;
    this.codeError.set(null);
    this.actionError.set(null);
    this.message.set(null);
    this.selection.set(selection);
  }

  /** `explained`: server za konflikt šalje razlog koji pomaže radniku. */
  private run(
    action: Observable<Reservation>,
    success: string | ((updated: Reservation) => string),
  ): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    action.subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.closePanel();
        this.message.set(typeof success === 'string' ? success : success(updated));
        this.refresh();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.actionError.set(errorMessage(error));
        this.refresh();
      },
    });
  }
}
