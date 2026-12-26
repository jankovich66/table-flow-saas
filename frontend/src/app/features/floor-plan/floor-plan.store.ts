import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, filter, interval, map, of, Subject, switchMap } from 'rxjs';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import {
  RestaurantAvailability,
  TableAvailability,
  TableStatusChangedEvent,
} from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ClockService } from '../../core/time/clock.service';
import { nextFullHour, slotEnd, SlotSelection, toInstant } from '../../core/time/slot';
import { bookableTimes, isBookable, nextBookable } from '../../core/time/slot-options';
import { classifyEvent } from './slot-event';

/** Najmanji razmak između osvežavanja zbog isteklih zaključavanja. */
const EXPIRY_REFRESH_MS = 5000;
const MINUTE_MS = 60_000;
/** Prikaz uživo gleda samo naredne minute, kao i konobarski panel. */
const LIVE_WINDOW_MINUTES = 15;
/** Gostima ističe vreme i kada niko ništa ne menja. */
const LIVE_REFRESH_MS = 30_000;

/** Stanje plana sale za izabrani termin. */
@Injectable()
export class FloorPlanStore {
  private readonly api = inject(RestaurantsApi);
  private readonly realtime = inject(RealtimeService);
  private readonly clock = inject(ClockService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly reload$ = new Subject<void>();
  private readonly selectedZoneId = signal<string | null>(null);
  private slug = '';
  private watching = false;
  private slotIsGuess = false;
  private lastExpiryRefresh = 0;

  readonly slot = signal<SlotSelection>(nextFullHour(new Date()));
  readonly partySize = signal(2);
  readonly availability = signal<RestaurantAvailability | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  /** Lokal bez rezervacija: prikazuje se sala u ovom trenutku, ne izabrani termin. */
  readonly live = signal(false);
  readonly connection = this.realtime.status;

  readonly slotStart = computed(() => toInstant(this.slot()));
  readonly restaurant = computed(() => this.availability()?.restaurant ?? null);
  /** Poznato tek kada stignu podaci restorana. */
  readonly slotEnd = computed(() =>
    slotEnd(this.slotStart(), this.restaurant()?.defaultReservationDurationMinutes ?? 0),
  );
  private readonly minute = computed(() => Math.floor(this.clock.now() / MINUTE_MS) * MINUTE_MS);
  /** Vremena koja mogu da se rezervišu izabranog dana; null dok se ne učitaju pravila. */
  readonly times = computed(() => {
    const restaurant = this.restaurant();
    return restaurant && bookableTimes(restaurant, this.slot().date, this.minute());
  });
  readonly bookable = computed(() => {
    const restaurant = this.restaurant();
    return !!restaurant && !this.live() && isBookable(restaurant, this.slot(), this.minute());
  });

  /** Da li prikazani stolovi zaista odgovaraju izabranom terminu. */
  readonly ready = computed(() => {
    const loaded = this.availability();
    if (!loaded) return false;
    return this.live()
      ? loaded.restaurant.bookingMode === 'LIVE_ONLY'
      : Date.parse(loaded.startTime) === Date.parse(this.slotStart());
  });

  /** Zone po redosledu stolova: zona sa stolom 1 je prva. */
  readonly zones = computed(() => {
    const loaded = this.availability();
    if (!loaded) return [];
    const firstTable = (zoneId: string) =>
      Math.min(...loaded.tables.filter((t) => t.zoneId === zoneId).map((t) => t.tableNumber));
    return [...loaded.zones].sort((a, b) => firstTable(a.id) - firstTable(b.id));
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

  constructor() {
    this.reload$
      .pipe(
        switchMap(() => {
          const live = this.live();
          const request = live
            ? this.api.availability(this.slug, new Date().toISOString(), LIVE_WINDOW_MINUTES)
            : this.api.availability(this.slug, this.slotStart());
          return request.pipe(
            map((data) => ({ data, live, error: null })),
            catchError((error: unknown) => of({ data: null, live, error })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ data, live, error }) => {
        this.loading.set(false);
        if (!data) {
          this.notFound.set(errorStatus(error) === 404);
          this.error.set(errorMessage(error));
          return;
        }
        this.error.set(null);
        const liveOnly = data.restaurant.bookingMode === 'LIVE_ONLY';
        if (liveOnly !== live) {
          // Odgovor je za pogrešan režim: učitava se ponovo pre prikaza.
          this.live.set(liveOnly);
          this.slotIsGuess = true;
          this.refresh();
          return;
        }
        this.availability.set(data);
        this.watch(data.restaurant.id);
        this.skipClosedHours();
      });

    interval(LIVE_REFRESH_MS)
      .pipe(
        filter(() => this.live()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.refresh());

    // Server istekle otkazuje na 30 s; ovo ih oslobađa čim odbrojavanje stigne do nule.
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
  }

  open(slug: string, slot?: SlotSelection): void {
    this.slug = slug;
    if (slot) this.slot.set(slot);
    this.slotIsGuess = !slot;
    this.refresh();
  }

  selectSlot(change: Partial<SlotSelection>): void {
    this.slotIsGuess = false;
    this.slot.update((slot) => ({ ...slot, ...change }));
    // Vreme sa prethodnog dana možda ne postoji na novom: bira se najbliže.
    const times = this.times();
    const { time } = this.slot();
    if (times && times.length > 0 && !times.includes(time)) {
      const nearest = times.find((t) => t > time) ?? times[times.length - 1];
      this.slot.update((slot) => ({ ...slot, time: nearest }));
    }
    this.refresh();
  }

  selectZone(zoneId: string): void {
    this.selectedZoneId.set(zoneId);
  }

  refresh(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  applyEvent(event: TableStatusChangedEvent): void {
    if (this.live()) {
      this.refresh();
      return;
    }
    const relevance = classifyEvent(event, this.slotStart(), this.slotEnd());
    if (relevance === 'unrelated') return;

    if (relevance === 'exact' && this.ready()) {
      const { status, occupiedUntil, expiresAt } = event;
      this.patchTable(event.tableId, { status, occupiedUntil, expiresAt });
      // Odgovor koji je već na putu možda je stariji od događaja.
      if (this.loading()) this.refresh();
      return;
    }
    this.refresh();
  }

  /** Početni termin je nagađanje; čim stigne radno vreme, prelazi se na prvi moguć. */
  private skipClosedHours(): void {
    const restaurant = this.restaurant();
    if (this.live() || !this.slotIsGuess || !restaurant) return;
    this.slotIsGuess = false;
    const next = nextBookable(restaurant, this.slot(), this.minute());
    if (next && !this.bookable()) {
      this.slot.set(next);
      this.refresh();
    }
  }

  private patchTable(tableId: string, change: Partial<TableAvailability>): void {
    this.availability.update(
      (loaded) =>
        loaded && {
          ...loaded,
          tables: loaded.tables.map((t) => (t.id === tableId ? { ...t, ...change } : t)),
        },
    );
  }

  private watch(restaurantId: string): void {
    if (this.watching) return;
    this.watching = true;
    this.realtime
      .watch(restaurantId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((message) => {
        // Učitava se novi raspored, a posle (ponovnog) ulaska u sobu nadoknađuje se sve što je propušteno.
        if (message.type === 'changed') this.applyEvent(message.event);
        else if (message.type !== 'pos') this.refresh();
      });
  }
}
