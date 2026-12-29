import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, exhaustMap, interval } from 'rxjs';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { ReservationsApi } from '../../core/api/reservations.api';
import { ManagedReservation, ReservationStatus } from '../../core/models/api.models';
import { forgetCode, rememberCode } from '../../core/saved-codes';
import { ClockService } from '../../core/time/clock.service';
import { formatLongDate, formatTime } from '../../core/time/slot';
import { ArrivalPass } from '../../shared/arrival-pass';
import { CalendarEntry } from '../../shared/calendar-file';
import { Notice } from '../../shared/notice';

/** Osoblje menja rezervaciju i dok gost gleda stranicu. */
const REFRESH_MS = 30_000;

const STATUS: Record<ReservationStatus, { label: string; tone: string }> = {
  HELD: { label: 'Čeka potvrdu', tone: 'bg-amber-400 text-slate-950' },
  CONFIRMED: { label: 'Potvrđena', tone: 'bg-emerald-400 text-slate-950' },
  SEATED: { label: 'U toku', tone: 'bg-emerald-400 text-slate-950' },
  WALK_IN: { label: 'U toku', tone: 'bg-emerald-400 text-slate-950' },
  COMPLETED: { label: 'Završena', tone: 'bg-slate-700 text-white' },
  NO_SHOW: { label: 'Nije iskorišćena', tone: 'bg-slate-700 text-white' },
  CANCELLED: { label: 'Otkazana', tone: 'bg-rose-600 text-white' },
};

/** Gost bez naloga gleda i otkazuje rezervaciju preko svog linka. */
@Component({
  selector: 'app-manage-reservation-page',
  imports: [ArrivalPass, Notice, RouterLink],
  template: `
    <main class="mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-12">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Tvoja rezervacija
      </h1>
      @if (error(); as message) {
        <app-notice
          class="mt-5"
          [message]="message"
          [actionLabel]="reservation() ? 'U redu' : 'Pokušaj ponovo'"
          (action)="reservation() ? error.set(null) : load()"
        />
      }
      @if (reservation(); as r) {
        <section
          class="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
          [attr.aria-label]="'Rezervacija: ' + r.restaurantName"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-xl font-bold break-words text-white">{{ r.restaurantName }}</h2>
              <p class="text-slate-400">{{ r.address }}, {{ r.city }}</p>
            </div>
            <p role="status" class="rounded-lg px-3 py-1 font-bold" [class]="status[r.status].tone">
              {{ status[r.status].label }}
            </p>
          </div>
          <p class="mt-6 text-lg text-slate-200 first-letter:uppercase">
            {{ date(r.startTime) }}
          </p>
          <p class="text-4xl font-extrabold text-white tabular-nums">
            {{ time(r.startTime) }}–{{ time(r.endTime) }}
          </p>
          @if (pass(); as entry) {
            <app-arrival-pass
              class="mt-6"
              [entry]="entry"
              [arrivalDeadline]="r.arrivalDeadline"
              [waitingForTable]="r.waitingForTable"
            />
          }
          <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            <dt class="text-slate-400">Sto</dt>
            <dd class="text-white">{{ r.tableNumber }} ({{ r.zoneName }})</dd>
            <dt class="text-slate-400">Broj osoba</dt>
            <dd class="text-white">{{ r.guestCount }}</dd>
            @if (r.guestName) {
              <dt class="text-slate-400">Ime</dt>
              <dd class="break-words text-white">{{ r.guestName }}</dd>
            }
          </dl>

          @if (canCancel()) {
            <div class="mt-6 border-t border-slate-800 pt-5">
              @if (asking()) {
                <p role="alert" class="text-white">
                  Otkazati rezervaciju? Sto odmah postaje dostupan drugima.
                </p>
                <div class="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    class="h-11 flex-1 rounded-lg bg-rose-600 px-4 font-semibold whitespace-nowrap text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
                    [disabled]="busy()"
                    (click)="cancel()"
                  >
                    Da, otkaži
                  </button>
                  <button
                    type="button"
                    class="btn-secondary flex-1 whitespace-nowrap"
                    [disabled]="busy()"
                    (click)="asking.set(false)"
                  >
                    Zadrži rezervaciju
                  </button>
                </div>
              } @else {
                <button
                  type="button"
                  class="h-11 w-full rounded-lg border border-rose-500/50 font-semibold text-rose-200 transition-colors hover:bg-rose-950"
                  (click)="asking.set(true)"
                >
                  Otkaži rezervaciju
                </button>
                <p class="mt-2 text-sm text-slate-400">
                  Možeš da otkažeš do {{ time(r.cancelUntil) }}, {{ date(r.cancelUntil) }}.
                </p>
              }
            </div>
          } @else if (r.status === 'CONFIRMED') {
            <p class="mt-6 border-t border-slate-800 pt-5 text-slate-300">
              Rok za otkazivanje preko linka je istekao u {{ time(r.cancelUntil) }}. Ako ne možeš da
              dođeš, javi se lokalu.
            </p>
          } @else if (r.status === 'SEATED') {
            <p class="mt-6 border-t border-slate-800 pt-5 text-slate-300">
              Dolazak je upisan. Prijatno!
            </p>
          } @else if (r.status === 'NO_SHOW') {
            <p class="mt-6 border-t border-slate-800 pt-5 text-slate-300">
              Rok za dolazak je istekao i sto je oslobođen. Ako ipak dolaziš, javi se konobaru: dok
              je sto slobodan, može da te primi.
            </p>
          } @else if (r.status === 'CANCELLED') {
            <p class="mt-6 border-t border-slate-800 pt-5 text-slate-300">
              Ova rezervacija je otkazana i sto više nije sačuvan za tebe.
            </p>
            <a [routerLink]="['/restaurants', r.restaurantSlug]" class="btn-primary mt-4 w-full"
              >Rezerviši ponovo</a
            >
          }
        </section>
      } @else if (!error()) {
        <div
          class="mt-6 h-80 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje rezervacije"
        ></div>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManageReservationPage {
  private readonly api = inject(ReservationsApi);
  private readonly clock = inject(ClockService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  protected readonly status = STATUS;
  protected readonly time = formatTime;
  protected readonly date = formatLongDate;
  protected readonly reservation = signal<ManagedReservation | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  /** Rok može da istekne i dok je stranica otvorena. */
  protected readonly canCancel = computed(() => {
    const reservation = this.reservation();
    return !!reservation?.canCancel && Date.parse(reservation.cancelUntil) >= this.clock.now();
  });

  /** Kod treba samo gostu koji tek dolazi. */
  protected readonly pass = computed<CalendarEntry | null>(() => {
    const reservation = this.reservation();
    if (reservation?.status !== 'CONFIRMED' || !reservation.code) return null;
    return { ...reservation, code: reservation.code, token: this.token };
  });

  constructor() {
    // Lični link ne sme u pretraživače.
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    this.destroyRef.onDestroy(() => meta.removeTag('name="robots"'));
    this.load();
    interval(REFRESH_MS)
      .pipe(
        // Prolazna greška pri osvežavanju ne sme da skloni već prikazane podatke.
        exhaustMap(() =>
          this.isOpen() && !this.busy()
            ? this.api.managed(this.token).pipe(catchError(() => EMPTY))
            : EMPTY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((reservation) => {
        // Odgovor može da bude stariji od upravo poslatog otkazivanja.
        if (this.isOpen() && !this.busy()) this.show(reservation);
      });
  }

  private isOpen(): boolean {
    const status = this.reservation()?.status;
    return status === 'CONFIRMED' || status === 'SEATED';
  }

  private show(reservation: ManagedReservation): void {
    this.reservation.set(reservation);
    const { code, status, restaurantSlug } = reservation;
    if (!code) return;
    if (status === 'CONFIRMED') rememberCode({ ...reservation, code });
    else forgetCode(restaurantSlug, code);
  }

  protected load(): void {
    this.error.set(null);
    this.api
      .managed(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (reservation) => this.show(reservation),
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }

  protected cancel(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api
      .cancelManaged(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (reservation) => {
          this.busy.set(false);
          this.asking.set(false);
          const { restaurantSlug, code } = this.reservation()!;
          if (code) forgetCode(restaurantSlug, code);
          this.show(reservation);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.asking.set(false);
          // Osoblje je u međuvremenu promenilo rezervaciju, pa se učitava ponovo.
          if (errorStatus(error) === 409) this.load();
          this.error.set(errorMessage(error));
        },
      });
  }
}
