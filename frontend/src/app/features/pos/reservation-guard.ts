import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { formatTime } from '../../core/time/slot';
import { people } from './pos-view';
import { PosStore } from './pos.store';

/** Potvrda pre nego što gost sedne za sto koji uskoro čeka rezervaciju. */
@Component({
  selector: 'app-reservation-guard',
  template: `
    <dialog
      #dialog
      aria-labelledby="guard-title"
      class="m-auto w-[min(30rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-700 bg-slate-900 p-5 text-lg text-slate-200 backdrop:bg-black/70 sm:p-6"
      (close)="store.closeGuard()"
    >
      @if (store.guard(); as guard) {
        @let start = time(guard.reservation.startTime);
        <h2 id="guard-title" class="text-2xl font-bold text-white">
          Sto {{ guard.table.tableNumber }}: rezervacija u {{ start }}
        </h2>
        <p class="mt-3">
          Ovaj sto ima rezervaciju u <strong class="text-white">{{ start }}</strong> ({{
            guard.reservation.guestName ?? 'gost'
          }}, {{ people(guard.reservation.guestCount) }}).
          @if (guard.blocked) {
            Do nje je ostalo manje od 20 minuta, pa sto ne može da primi drugog gosta.
          } @else {
            {{ guard.action === 'open' ? 'Walk-in gost' : 'Gost' }} može da ostane najduže do
            {{ start }} (još {{ guard.minutes }} min). Nastavi?
          }
        </p>
        @if (guard.blocked && !guard.suggestion) {
          <p class="mt-3 text-amber-200">Trenutno nema drugog odgovarajućeg slobodnog stola.</p>
        }
        <div class="mt-6 flex flex-wrap gap-3">
          @if (!guard.blocked) {
            <button type="button" class="btn-primary h-14 flex-1" (click)="store.acceptGuard()">
              Nastavi
            </button>
          } @else if (guard.suggestion; as free) {
            <button
              type="button"
              class="btn-primary h-14 flex-1"
              (click)="store.acceptSuggestion(free)"
            >
              {{ guard.action === 'open' ? 'Otvori sto' : 'Prebaci na sto' }}
              {{ free.tableNumber }} ({{ free.capacity }} mesta)
            </button>
          }
          <button type="button" class="btn-secondary h-14" (click)="dialog.close()">Nazad</button>
        </div>
      }
    </dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationGuard {
  protected readonly store = inject(PosStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly time = formatTime;
  protected readonly people = people;

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }
}
