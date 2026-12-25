import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { formatCountdown, formatLongDate, formatTime } from '../../core/time/slot';
import { BookingForm } from './booking-form';
import { BookingStore } from './booking.store';
import { FloorPlanStore } from './floor-plan.store';

const LAST_MINUTE_MS = 60_000;

@Component({
  selector: 'app-booking-drawer',
  imports: [BookingForm],
  template: `
    @let state = booking.state();
    <aside
      #panel
      role="dialog"
      aria-labelledby="booking-title"
      tabindex="-1"
      (keydown.escape)="booking.close()"
      class="animate-drawer-up lg:animate-drawer-in fixed inset-x-0 bottom-0 z-20 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-slate-900 p-6 shadow-2xl shadow-black/60 outline-none lg:inset-y-0 lg:right-0 lg:left-auto lg:max-h-none lg:w-96 lg:rounded-none lg:border-t-0 lg:border-l"
    >
      @if (state.step !== 'idle') {
        <header class="flex items-start justify-between gap-4">
          <div>
            <h2 id="booking-title" class="text-2xl font-bold text-white">
              @if (state.step === 'confirmed') {
                Rezervacija je potvrđena
              } @else {
                Sto {{ state.table.tableNumber }}
              }
            </h2>
            <p class="mt-1 text-slate-300">{{ slotLabel() }}</p>
          </div>
          <button
            type="button"
            aria-label="Zatvori"
            class="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            [disabled]="booking.submitting()"
            (click)="booking.close()"
          >
            <svg viewBox="0 0 20 20" class="size-5 stroke-current stroke-2" aria-hidden="true">
              <path d="M4 4l12 12M16 4L4 16" stroke-linecap="round" />
            </svg>
          </button>
        </header>
      }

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
          <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3" role="status">
            <dt class="text-slate-400">Restoran</dt>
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
          <button type="button" class="btn-primary mt-8 w-full" (click)="booking.close()">
            Gotovo
          </button>
        }
      }
    </aside>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingDrawer {
  protected readonly booking = inject(BookingStore);
  protected readonly floor = inject(FloorPlanStore);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected readonly slotLabel = computed(() => {
    const start = this.floor.slotStart();
    return `${formatLongDate(start)}, ${formatTime(start)}–${formatTime(this.floor.slotEnd())}`;
  });
  protected readonly countdown = computed(() => formatCountdown(this.booking.remainingMs()));
  protected readonly lastMinute = computed(() => this.booking.remainingMs() <= LAST_MINUTE_MS);

  constructor() {
    afterNextRender(() => this.panel().nativeElement.focus());
  }
}
