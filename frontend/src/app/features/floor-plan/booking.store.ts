import { computed, effect, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { ReservationsApi } from '../../core/api/reservations.api';
import {
  ConfirmedReservation,
  ConfirmRequest,
  Reservation,
  TableAvailability,
} from '../../core/models/api.models';
import { rememberCode } from '../../core/saved-codes';
import { ClockService } from '../../core/time/clock.service';
import { FloorPlanStore } from './floor-plan.store';

const STORAGE_KEY = 'table-flow.hold';

export type BookingState =
  | { step: 'idle' }
  | { step: 'locking'; table: TableAvailability }
  | { step: 'form'; table: TableAvailability; reservation: Reservation }
  | { step: 'expired'; table: TableAvailability }
  | { step: 'confirmed'; table: TableAvailability; reservation: ConfirmedReservation };

/** Tok rezervacije: zaključavanje stola, odbrojavanje i potvrda. */
@Injectable()
export class BookingStore implements OnDestroy {
  private readonly api = inject(ReservationsApi);
  private readonly floor = inject(FloorPlanStore);
  private readonly clock = inject(ClockService);

  private readonly current = signal<BookingState>({ step: 'idle' });
  private readonly pendingRestore = signal<Reservation | null>(null);

  readonly state = this.current.asReadonly();
  readonly submitting = signal(false);
  /** Greška potvrde, prikazana u panelu. */
  readonly formError = signal<string | null>(null);
  /** Greška zaključavanja, prikazana iznad mape. */
  readonly lockError = signal<string | null>(null);

  readonly active = computed(() => this.current().step !== 'idle');
  readonly tableId = computed(() => {
    const state = this.current();
    return state.step === 'idle' || state.step === 'expired' ? null : state.table.id;
  });
  readonly remainingMs = computed(() => {
    const state = this.current();
    if (state.step !== 'form' || !state.reservation.expiresAt) return 0;
    return Math.max(0, Date.parse(state.reservation.expiresAt) - this.clock.now());
  });

  constructor() {
    effect(() => {
      const state = this.current();
      const timeIsUp = state.step === 'form' && this.remainingMs() === 0;
      // Dok potvrda traje, o isteku odlučuje server.
      if (timeIsUp && !this.submitting()) untracked(() => this.expire());
    });

    // Vlasnik je u međuvremenu isključio rezervacije; server je već oslobodio sto.
    effect(() => {
      if (!this.floor.live()) return;
      untracked(() => {
        const { step } = this.current();
        if (step === 'confirmed' || (step === 'idle' && !this.lockError())) return;
        this.clearSaved();
        this.submitting.set(false);
        this.current.set({ step: 'idle' });
        this.lockError.set('Lokal je upravo prestao da prima rezervacije. Sto nije rezervisan.');
      });
    });

    effect(() => {
      const saved = this.pendingRestore();
      if (saved && this.floor.ready()) untracked(() => this.restore(saved));
    });
  }

  /** Započeta rezervacija iz ovog taba, ako je stranica osvežena. */
  readSaved(slug: string): Reservation | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw) as { slug: string; reservation: Reservation };
      const { expiresAt } = saved.reservation;
      if (saved.slug !== slug || !expiresAt || Date.parse(expiresAt) <= Date.now()) return null;
      this.pendingRestore.set(saved.reservation);
      return saved.reservation;
    } catch {
      return null;
    }
  }

  lock(table: TableAvailability): void {
    const restaurant = this.floor.restaurant();
    if (this.active() || !restaurant || !this.floor.ready() || !this.floor.bookable()) return;

    this.lockError.set(null);
    this.formError.set(null);
    const locking: BookingState = { step: 'locking', table };
    this.current.set(locking);
    this.api
      .hold({
        restaurantId: restaurant.id,
        tableId: table.id,
        startTime: this.floor.slotStart(),
        guestCount: this.floor.partySize(),
      })
      .subscribe({
        next: (reservation) => {
          // Panel je u međuvremenu zatvoren: sto se odmah oslobađa.
          if (this.current() !== locking) {
            this.release(reservation.id);
            return;
          }
          this.save(reservation);
          this.current.set({ step: 'form', table, reservation });
        },
        error: (error: unknown) => {
          if (this.current() !== locking) return;
          this.current.set({ step: 'idle' });
          this.lockError.set(
            errorStatus(error) === 409
              ? `Sto ${table.tableNumber} je upravo zauzet. Izaberi drugi sto.`
              : errorMessage(error),
          );
          this.floor.refresh();
        },
      });
  }

  confirm(request: ConfirmRequest): void {
    const state = this.current();
    if (state.step !== 'form' || this.submitting()) return;

    this.submitting.set(true);
    this.formError.set(null);
    this.api.confirm(state.reservation.id, request).subscribe({
      next: (reservation) => {
        this.submitting.set(false);
        this.clearSaved();
        const restaurantSlug = this.floor.restaurant()?.slug;
        if (restaurantSlug) rememberCode({ ...reservation, restaurantSlug });
        this.current.set({ step: 'confirmed', table: state.table, reservation });
        this.floor.refresh();
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        if (errorStatus(error) === 410) this.expire();
        else this.formError.set(errorMessage(error));
      },
    });
  }

  /** Zatvara panel; nepotvrđen sto se oslobađa. */
  close(): void {
    // Potvrda je već poslata, pa otkazivanje sada ne bi imalo jasan ishod.
    if (this.submitting()) return;
    const state = this.current();
    this.current.set({ step: 'idle' });
    if (state.step === 'form') {
      this.clearSaved();
      this.release(state.reservation.id);
    }
  }

  ngOnDestroy(): void {
    this.close();
  }

  private release(id: string): void {
    // Ako otkazivanje ne uspe, server sam oslobađa sto kada hold istekne.
    this.api.release(id).subscribe({
      next: () => this.floor.refresh(),
      error: () => this.floor.refresh(),
    });
  }

  private expire(): void {
    const state = this.current();
    if (state.step !== 'form') return;
    this.clearSaved();
    this.current.set({ step: 'expired', table: state.table });
    this.floor.refresh();
  }

  private restore(saved: Reservation): void {
    this.pendingRestore.set(null);
    const table = this.floor.availability()?.tables.find((t) => t.id === saved.tableId);
    if (table?.status === 'HELD' && table.expiresAt === saved.expiresAt) {
      this.floor.selectZone(table.zoneId);
      this.current.set({ step: 'form', table, reservation: saved });
    } else {
      this.clearSaved();
    }
  }

  private save(reservation: Reservation): void {
    const slug = this.floor.restaurant()?.slug;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ slug, reservation }));
    } catch {
      // Bez skladišta radi sve osim nastavka posle osvežavanja stranice.
    }
  }

  private clearSaved(): void {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Isto kao u save().
    }
  }
}
