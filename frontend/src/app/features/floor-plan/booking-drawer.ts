import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatCountdown, formatLongDate, formatTime } from '../../core/time/slot';
import { ArrivalPass } from '../../shared/arrival-pass';
import { CalendarEntry } from '../../shared/calendar-file';
import { Drawer } from '../../shared/drawer';
import { ManageLink } from './manage-link';
import { BookingForm } from './booking-form';
import { BookingStore } from './booking.store';
import { FloorPlanStore } from './floor-plan.store';

const LAST_MINUTE_MS = 60_000;

@Component({
  selector: 'app-booking-drawer',
  imports: [ArrivalPass, BookingForm, Drawer, ManageLink],
  template: `
    @let state = booking.state();
    <app-drawer
      [heading]="heading()"
      [subheading]="slotLabel()"
      [busy]="booking.submitting()"
      (closed)="booking.close()"
    >
      @switch (state.step) {
        @case ('locking') {
          <p role="status" class="mt-8 animate-pulse text-slate-300">Zaključavanje stola…</p>
        }
        @case ('form') {
          <div
            class="my-6 flex items-center justify-between gap-4 rounded-lg px-4 py-3 transition-colors"
            [class]="lastMinute() ? 'bg-rose-950 text-rose-100' : 'bg-amber-950 text-amber-100'"
          >
            <span>Sto te čeka još</span>
            <span role="timer" class="text-2xl font-extrabold tabular-nums">{{ countdown() }}</span>
          </div>
          <app-booking-form
            [capacity]="state.table.capacity"
            [guestCount]="state.reservation.guestCount"
            [submitting]="booking.submitting()"
            [error]="booking.formError()"
            (confirmed)="booking.confirm($event)"
            (cancelled)="booking.close()"
          />
        }
        @case ('expired') {
          <p role="alert" class="mt-6 text-slate-300">
            Vreme za potvrdu je isteklo i sto je ponovo dostupan svima. Izaberi ga ponovo ako je još
            slobodan.
          </p>
          <button type="button" class="btn-primary mt-6 w-full" (click)="booking.close()">
            Izaberi sto ponovo
          </button>
        }
        @case ('confirmed') {
          @if (pass(); as entry) {
            <app-arrival-pass
              class="mt-6"
              [entry]="entry"
              [arrivalDeadline]="state.reservation.arrivalDeadline"
            />
          }
          <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3" role="status">
            <dt class="text-slate-400">Lokal</dt>
            <dd class="text-white">{{ floor.restaurant()?.name }}</dd>
            <dt class="text-slate-400">Sto</dt>
            <dd class="text-white">{{ state.table.tableNumber }}</dd>
            <dt class="text-slate-400">Broj osoba</dt>
            <dd class="text-white">{{ state.reservation.guestCount }}</dd>
            <dt class="text-slate-400">Ime</dt>
            <dd class="break-words text-white">{{ state.reservation.guestName }}</dd>
            <dt class="text-slate-400">Telefon</dt>
            <dd class="text-white">{{ state.reservation.guestPhone }}</dd>
          </dl>
          <app-manage-link class="mt-6" [token]="state.reservation.manageToken" />
          <button type="button" class="btn-secondary mt-3 w-full" (click)="booking.close()">
            Gotovo
          </button>
        }
      }
    </app-drawer>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingDrawer {
  protected readonly booking = inject(BookingStore);
  protected readonly floor = inject(FloorPlanStore);

  protected readonly heading = computed(() => {
    const state = this.booking.state();
    if (state.step === 'idle') return '';
    return state.step === 'confirmed'
      ? 'Rezervacija je potvrđena'
      : `Sto ${state.table.tableNumber}`;
  });
  protected readonly pass = computed<CalendarEntry | null>(() => {
    const state = this.booking.state();
    const restaurant = this.floor.restaurant();
    if (state.step !== 'confirmed' || !restaurant) return null;
    const { startTime, endTime, code, manageToken } = state.reservation;
    return {
      restaurantName: restaurant.name,
      address: restaurant.address,
      city: restaurant.city,
      tableNumber: state.table.tableNumber,
      startTime,
      endTime,
      code,
      token: manageToken,
    };
  });
  protected readonly slotLabel = computed(() => {
    const start = this.floor.slotStart();
    return `${formatLongDate(start)}, ${formatTime(start)}–${formatTime(this.floor.slotEnd())}`;
  });
  protected readonly countdown = computed(() => formatCountdown(this.booking.remainingMs()));
  protected readonly lastMinute = computed(() => this.booking.remainingMs() <= LAST_MINUTE_MS);
}
