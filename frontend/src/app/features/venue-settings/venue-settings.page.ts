import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { errorMessage } from '../../core/api/api-error';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { AuthStore } from '../../core/auth/auth.store';
import { VenueSettings } from '../../core/models/api.models';
import { HasUnsavedChanges } from '../../core/unsaved-changes.guard';
import { Notice } from '../../shared/notice';
import { createVenueForm, VenueFields, VenueForm, venueFormError } from '../../shared/venue-fields';

@Component({
  selector: 'app-venue-settings-page',
  imports: [Notice, ReactiveFormsModule, VenueFields],
  template: `
    <main class="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Podešavanja lokala
      </h1>
      <p class="mt-1 text-slate-400">Izmene su odmah vidljive gostima i osoblju.</p>

      @if (form(); as venue) {
        <form [formGroup]="venue" (ngSubmit)="save(venue)" class="mt-8" novalidate>
          <app-venue-fields [form]="venue" />

          @if (warning(); as text) {
            <p class="mt-6 rounded-lg bg-amber-950 px-4 py-3 text-amber-100">{{ text }}</p>
          }
          @if (error(); as message) {
            <p role="alert" class="mt-6 text-rose-300">{{ message }}</p>
          }
          <div class="mt-6 flex flex-wrap items-center gap-4">
            <button type="submit" class="btn-primary" [disabled]="saving() || venue.pristine">
              {{ saving() ? 'Čuvanje…' : 'Sačuvaj izmene' }}
            </button>
            @if (venue.dirty && !saving()) {
              <button type="button" class="btn-secondary" (click)="reset()">Odbaci izmene</button>
            }
            <p role="status" class="font-semibold text-emerald-300">
              {{ saved() && venue.pristine ? 'Podešavanja su sačuvana.' : '' }}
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

  private settings: VenueSettings | null = null;
  protected readonly form = signal<VenueForm | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Ranije potvrđene rezervacije koje se ne slažu sa podešavanjima. */
  protected readonly warning = signal<string | null>(null);

  constructor() {
    this.load();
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
    if (this.settings) this.show(this.settings);
  }

  protected save(form: VenueForm): void {
    if (this.saving()) return;
    if (form.invalid) {
      this.error.set(venueFormError(form));
      return;
    }
    const { description, lastSeatingTime, imageUrl, ...rest } = form.getRawValue();
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);
    form.disable({ emitEvent: false });
    // Bez prekida pri odlasku: poslato čuvanje se svakako izvršava.
    this.api
      .update({
        ...rest,
        description: description.trim() || null,
        lastSeatingTime: lastSeatingTime || null,
        imageUrl: imageUrl.trim() || null,
      })
      .subscribe({
        next: (settings) => {
          this.saving.set(false);
          this.saved.set(true);
          this.show(settings);
          // Naziv lokala stoji i u prijavi, za konobarski panel.
          this.auth.verify().subscribe();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          form.enable({ emitEvent: false });
          this.error.set(errorMessage(error));
        },
      });
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form()?.dirty) event.preventDefault();
  }

  private show(settings: VenueSettings): void {
    this.settings = settings;
    this.form.set(createVenueForm(settings));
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
