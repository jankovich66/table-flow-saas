import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, filter, interval, switchMap } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { AuthStore } from '../../core/auth/auth.store';
import { VenueSettings } from '../../core/models/api.models';
import { HasUnsavedChanges } from '../../core/unsaved-changes.guard';
import { Notice } from '../../shared/notice';
import { createVenueForm, VenueFields, venueFormError } from '../../shared/venue-fields';
import { ExternalPosKey } from './external-pos-key';

/** Dok vlasnik povezuje kasu, stranica sama pokazuje kada se javila. */
const POS_REFRESH_MS = 10_000;
const GRACE_MINUTES = [10, 15, 20, 30];

type SettingsForm = ReturnType<typeof createSettingsForm>;

function createSettingsForm(settings: VenueSettings) {
  return new FormGroup({
    venue: createVenueForm(settings),
    noShowGraceMinutes: new FormControl(settings.noShowGraceMinutes),
    qrCheckInEnabled: new FormControl(settings.qrCheckInEnabled, { nonNullable: true }),
    posMode: new FormControl(settings.posMode, { nonNullable: true }),
  });
}

@Component({
  selector: 'app-venue-settings-page',
  imports: [ExternalPosKey, Notice, ReactiveFormsModule, RouterLink, VenueFields],
  template: `
    <main class="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Podešavanja lokala
      </h1>
      <p class="mt-1 text-slate-400">Izmene su odmah vidljive gostima i osoblju.</p>

      @if (form(); as settings) {
        <form [formGroup]="settings" (ngSubmit)="save(settings)" class="mt-8" novalidate>
          <app-venue-fields [form]="settings.controls.venue" />

          <section aria-labelledby="arrival-title" class="mt-10 border-t border-slate-800 pt-6">
            <h2 id="arrival-title" class="text-xl font-bold text-white">
              Dolazak gostiju sa rezervacijom
            </h2>
            <div class="mt-4">
              <label for="grace" class="field-label">Koliko se sto čuva gostu koji kasni</label>
              <select
                id="grace"
                class="field sm:max-w-xs"
                formControlName="noShowGraceMinutes"
                aria-describedby="grace-help"
              >
                @for (minutes of graceOptions(); track minutes) {
                  <option [ngValue]="minutes">{{ minutes }} minuta</option>
                }
                <option [ngValue]="null">Do kraja termina</option>
              </select>
              <p id="grace-help" class="mt-2 text-sm text-slate-400">
                Kada rok istekne, sto se sam oslobađa. Ako prethodni gosti još nisu platili, rok
                počinje tek kada odu.
              </p>
            </div>
            <label class="choice mt-5 items-start">
              <input
                type="checkbox"
                class="mt-1 size-4 shrink-0 accent-emerald-400"
                formControlName="qrCheckInEnabled"
              />
              <span>
                <span class="block font-semibold text-white">Potvrda dolaska preko QR koda</span>
                <span class="block text-sm text-slate-400">
                  Gost skenira nalepnicu na stolu i upiše kod rezervacije. Konobar i dalje može da
                  upiše dolazak.
                </span>
              </span>
            </label>
            <a
              routerLink="/admin/qr"
              class="mt-3 inline-block py-2 font-semibold text-slate-200 underline underline-offset-4 hover:text-white"
              >Odštampaj QR nalepnice za stolove</a
            >
          </section>

          <section aria-labelledby="pos-title" class="mt-10 border-t border-slate-800 pt-6">
            <h2 id="pos-title" class="text-xl font-bold text-white">Kasa</h2>
            <div class="mt-4 grid gap-3" role="radiogroup" aria-labelledby="pos-title">
              <label class="choice items-start">
                <input
                  type="radio"
                  class="mt-1 size-4 shrink-0 accent-emerald-400"
                  formControlName="posMode"
                  value="BUILT_IN"
                />
                <span>
                  <span class="block font-semibold text-white">Table Flow POS kasa</span>
                  <span class="block text-sm text-slate-400">
                    Račune otvaraš i naplaćuješ ovde, a mapa se menja sama.
                  </span>
                </span>
              </label>
              <label class="choice items-start">
                <input
                  type="radio"
                  class="mt-1 size-4 shrink-0 accent-emerald-400"
                  formControlName="posMode"
                  value="EXTERNAL"
                />
                <span>
                  <span class="block font-semibold text-white">Kasa koju već imamo</span>
                  <span class="block text-sm text-slate-400">
                    Program Most na računaru kase javlja samo koji su stolovi zauzeti, bez artikala
                    i iznosa. POS kasa se sakriva iz menija.
                  </span>
                </span>
              </label>
            </div>
            @if (settings.controls.posMode.value === 'EXTERNAL') {
              @if (current()?.posMode === 'EXTERNAL') {
                <app-external-pos-key
                  class="mt-6"
                  [active]="current()!.externalPosKeyActive"
                  [lastSyncAt]="current()!.externalPosLastSyncAt"
                  (changed)="keyChanged($event)"
                />
              } @else {
                <p class="mt-4 text-slate-300">Prvo sačuvaj izmene, pa ovde napravi ključ.</p>
              }
            }
          </section>

          @if (warning(); as text) {
            <p class="mt-6 rounded-lg bg-amber-950 px-4 py-3 text-amber-100">{{ text }}</p>
          }
          @if (error(); as message) {
            <p role="alert" class="mt-6 text-rose-300">{{ message }}</p>
          }
          <div class="mt-6 flex flex-wrap items-center gap-4">
            <button type="submit" class="btn-primary" [disabled]="saving() || settings.pristine">
              {{ saving() ? 'Čuvanje…' : 'Sačuvaj izmene' }}
            </button>
            @if (settings.dirty && !saving()) {
              <button type="button" class="btn-secondary" (click)="reset()">Odbaci izmene</button>
            }
            <p role="status" class="font-semibold text-emerald-300">
              {{ saved() && settings.pristine ? 'Podešavanja su sačuvana.' : '' }}
            </p>
          </div>
        </form>
      } @else if (error()) {
        <app-notice
          class="mt-6 block"
          [message]="error()!"
          actionLabel="Pokušaj ponovo"
          (action)="load()"
        />
      } @else {
        <div
          class="mt-8 h-96 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje podešavanja"
        ></div>
      }
    </main>
  `,
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VenueSettingsPage implements HasUnsavedChanges {
  private readonly api = inject(VenueSettingsApi);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly current = signal<VenueSettings | null>(null);
  protected readonly form = signal<SettingsForm | null>(null);
  /** I ranije sačuvan rok koji nije među ponuđenim. */
  protected readonly graceOptions = computed(() => {
    const saved = this.form()?.controls.noShowGraceMinutes.defaultValue;
    return [...new Set([...GRACE_MINUTES, ...(saved ? [saved] : [])])].sort((a, b) => a - b);
  });
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Ranije potvrđene rezervacije koje se ne slažu sa podešavanjima. */
  protected readonly warning = signal<string | null>(null);

  constructor() {
    this.load();
    interval(POS_REFRESH_MS)
      .pipe(
        filter(() => this.current()?.posMode === 'EXTERNAL' && !this.saving()),
        switchMap(() => this.api.get().pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(),
      )
      .subscribe(({ externalPosKeyActive, externalPosLastSyncAt }) =>
        this.current.update(
          (settings) => settings && { ...settings, externalPosKeyActive, externalPosLastSyncAt },
        ),
      );
  }

  confirmDiscard(): boolean {
    return !this.form()?.dirty || confirm('Nesačuvane izmene će biti izgubljene. Nastavi?');
  }

  protected load(): void {
    this.error.set(null);
    this.api
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => this.show(settings),
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }

  protected reset(): void {
    this.error.set(null);
    this.saved.set(false);
    const saved = this.current();
    if (saved) this.show(saved);
  }

  protected save(form: SettingsForm): void {
    if (this.saving()) return;
    if (form.invalid) {
      this.error.set(venueFormError(form.controls.venue));
      return;
    }
    const { venue, ...arrival } = form.getRawValue();
    const { description, lastSeatingTime, imageUrl, ...rest } = venue;
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);
    form.disable({ emitEvent: false });
    // Bez prekida pri odlasku: poslato čuvanje se svakako izvršava.
    this.api
      .update({
        ...rest,
        ...arrival,
        description: description.trim() || null,
        lastSeatingTime: lastSeatingTime || null,
        imageUrl: imageUrl.trim() || null,
      })
      .subscribe({
        next: (settings) => {
          this.saving.set(false);
          this.saved.set(true);
          this.show(settings);
          // Naziv lokala i izbor kase stoje i u prijavi, za panel i meni.
          this.auth.verify().subscribe();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          form.enable({ emitEvent: false });
          this.error.set(errorMessage(error));
        },
      });
  }

  /** Ključ se čuva odmah i ne dira izmene u obrascu. */
  protected keyChanged(active: boolean): void {
    this.current.update(
      (settings) =>
        settings && {
          ...settings,
          externalPosKeyActive: active,
          externalPosLastSyncAt: active ? settings.externalPosLastSyncAt : null,
        },
    );
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form()?.dirty) event.preventDefault();
  }

  private show(settings: VenueSettings): void {
    this.current.set(settings);
    this.form.set(createSettingsForm(settings));
    this.warning.set(upcomingWarning(settings));
  }
}

export function upcomingWarning(settings: VenueSettings): string | null {
  const { bookingMode, upcomingReservations, upcomingOutsideHours } = settings;
  if (bookingMode === 'LIVE_ONLY' && upcomingReservations > 0) {
    return `Lokal više ne prima rezervacije, ali ranije potvrđene i dalje važe. Preostalo ih je: ${upcomingReservations}.`;
  }
  return upcomingOutsideHours > 0
    ? `Ranije potvrđene rezervacije van radnog vremena i dalje važe. Ima ih: ${upcomingOutsideHours}. Proveri ih sa gostima.`
    : null;
}
