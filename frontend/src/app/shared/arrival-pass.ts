import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatCode } from '../core/reservation-code';
import { formatTime } from '../core/time/slot';
import { CalendarEntry, downloadCalendar } from './calendar-file';

/** Kod koji gost kaže konobaru, rok za dolazak i dodavanje u kalendar. */
@Component({
  selector: 'app-arrival-pass',
  template: `
    <div class="rounded-xl bg-emerald-950 px-4 py-4 text-center text-emerald-100">
      <p class="font-semibold">Tvoj kod za konobara</p>
      <p class="mt-1 text-5xl font-extrabold tracking-wide text-white tabular-nums">{{ code() }}</p>
      <p class="mt-2 text-sm">
        @if (waitingForTable()) {
          Prethodni gosti još završavaju. Tvoj sto je sačuvan i rok za dolazak ne teče.
        } @else {
          Reci ga kad stigneš.
          @if (arrivalDeadline(); as deadline) {
            Sto čuvamo do <strong class="text-white">{{ time(deadline) }}</strong>.
          }
        }
      </p>
    </div>
    <button type="button" class="btn-secondary mt-3 w-full" (click)="download()">
      Dodaj u kalendar
    </button>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArrivalPass {
  readonly entry = input.required<CalendarEntry>();
  readonly arrivalDeadline = input<string | null>(null);
  readonly waitingForTable = input(false);

  protected readonly code = computed(() => formatCode(this.entry().code));
  protected readonly time = formatTime;

  protected download(): void {
    downloadCalendar(this.entry());
  }
}
