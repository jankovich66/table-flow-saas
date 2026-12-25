import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { StaffReservation, TableAvailability } from '../../core/models/api.models';
import { closingAfter } from '../../core/time/opening-hours';
import { ClockService } from '../../core/time/clock.service';
import { BookingRules } from '../../core/time/slot-options';
import { formatTime } from '../../core/time/slot';
import { guestLabel } from './reservation-view';
import { walkInOptions } from './walk-in-options';

const DEFAULT_GUESTS = 2;

@Component({
  selector: 'app-walk-in-form',
  template: `
    @if (warning(); as text) {
      <p role="alert" class="mt-6 rounded-lg bg-amber-950 px-4 py-3 text-amber-100">{{ text }}</p>
    }

    <div class="mt-6 flex items-center justify-between gap-4">
      <span id="walk-in-guests" class="font-medium text-slate-200">Broj osoba</span>
      <div class="flex items-center gap-2" role="group" aria-labelledby="walk-in-guests">
        <button
          type="button"
          class="btn-secondary w-12 px-0 text-xl"
          aria-label="Manje osoba"
          [disabled]="guests() <= 1"
          (click)="guests.set(guests() - 1)"
        >
          −
        </button>
        <output class="w-10 text-center text-xl font-bold text-white tabular-nums">{{
          guests()
        }}</output>
        <button
          type="button"
          class="btn-secondary w-12 px-0 text-xl"
          aria-label="Više osoba"
          [disabled]="guests() >= table().capacity"
          (click)="guests.set(guests() + 1)"
        >
          +
        </button>
      </div>
    </div>

    <h3 class="mt-8 font-semibold text-white">Walk-in gost (zauzmi odmah)</h3>
    <div class="mt-3 grid gap-3">
      @for (option of options()?.fixed; track option.minutes) {
        <button
          type="button"
          class="btn-primary h-14 justify-between"
          [disabled]="busy() || !option.available"
          (click)="seat(option.minutes)"
        >
          <span>{{ option.minutes }} minuta</span>
          <span class="font-medium tabular-nums">do {{ time(option.endsAt) }}</span>
        </button>
      }
      @if (options()?.untilLimit; as option) {
        <button
          type="button"
          class="btn-secondary h-14 justify-between"
          [disabled]="busy()"
          (click)="seat(option.minutes)"
        >
          <span>Do {{ time(option.endsAt) }}</span>
          <span class="font-medium tabular-nums">{{ option.minutes }} minuta</span>
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WalkInForm {
  private readonly clock = inject(ClockService);

  readonly table = input.required<TableAvailability>();
  readonly next = input.required<StaffReservation | null>();
  readonly hours = input.required<BookingRules | null>();
  readonly busy = input.required<boolean>();
  readonly seated = output<{ guestCount: number; durationMinutes: number }>();

  private readonly tableId = computed(() => this.table().id);
  /** Vraća se na početnu vrednost samo kada se izabere drugi sto. */
  protected readonly guests = linkedSignal(() => {
    this.tableId();
    return DEFAULT_GUESTS;
  });
  protected readonly options = computed(() => {
    const hours = this.hours();
    return hours && walkInOptions(this.clock.now(), this.next()?.startTime ?? null, hours);
  });
  protected readonly warning = computed(() => {
    const next = this.next();
    const options = this.options();
    const hours = this.hours();
    if (!options || !hours) return null;
    if (options.refusal === 'closed') {
      return `Restoran sada ne radi. Radno vreme je ${hours.openingTime}–${hours.closingTime}.`;
    }
    if (options.refusal) return `Poslednji prijem gostiju je bio u ${hours.lastSeatingTime}.`;
    if (options.fixed.every((o) => o.available)) return null;
    // Ograničava ono što dolazi prvo.
    const closesAt = closingAfter(hours, new Date(this.clock.now()))?.getTime() ?? Infinity;
    if (!next || closesAt <= Date.parse(next.startTime)) {
      return `Restoran se zatvara u ${hours.closingTime}.`;
    }
    return `Uskoro nailazi rezervacija: ${formatTime(next.startTime)}, ${guestLabel(next)}, broj osoba: ${next.guestCount}.`;
  });
  protected readonly time = formatTime;

  protected seat(durationMinutes: number): void {
    this.seated.emit({ guestCount: this.guests(), durationMinutes });
  }
}
