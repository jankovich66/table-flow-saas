import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { StaffReservation } from '../../core/models/api.models';
import { ClockService } from '../../core/time/clock.service';
import { formatCountdown, formatTime } from '../../core/time/slot';
import { CURRENT_WINDOW_MINUTES, guestLabel, isOpen, STATUS_LABEL } from './reservation-view';

@Component({
  selector: 'app-reservation-actions',
  template: `
    @let r = reservation();
    <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
      <dt class="text-slate-400">Gost</dt>
      <dd class="font-semibold break-words text-white">{{ guest() }}</dd>
      <dt class="text-slate-400">Vreme</dt>
      <dd class="text-white tabular-nums">{{ time(r.startTime) }}–{{ time(r.endTime) }}</dd>
      <dt class="text-slate-400">Broj osoba</dt>
      <dd class="text-white">{{ r.guestCount }}</dd>
      @if (r.guestPhone) {
        <dt class="text-slate-400">Telefon</dt>
        <dd>
          <a [href]="'tel:' + r.guestPhone" class="text-white underline underline-offset-4">{{
            r.guestPhone
          }}</a>
        </dd>
      }
      <dt class="text-slate-400">Status</dt>
      <dd class="text-white">{{ statusLabel[r.status] }}</dd>
      @if (r.status === 'HELD') {
        <dt class="text-slate-400">Ističe za</dt>
        <dd class="text-amber-200 tabular-nums">{{ countdown() }}</dd>
      }
    </dl>

    <div class="mt-8 grid gap-3">
      @if (r.status === 'HELD') {
        <button
          type="button"
          class="btn-secondary h-14"
          [disabled]="busy()"
          (click)="cancelled.emit()"
        >
          Oslobodi zaključan sto
        </button>
      } @else if (open()) {
        @if (confirmingCancel()) {
          <p role="alert" class="text-slate-200">
            Otkazana rezervacija ne može da se vrati. Otkazati?
          </p>
          <button
            type="button"
            class="inline-flex h-14 items-center justify-center rounded-lg bg-rose-600 px-5 font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
            [disabled]="busy()"
            (click)="cancelled.emit()"
          >
            Da, otkaži rezervaciju
          </button>
          <button
            type="button"
            class="btn-secondary h-14"
            [disabled]="busy()"
            (click)="confirmingCancel.set(false)"
          >
            Ne, zadrži
          </button>
        } @else {
          @if (started()) {
            <button
              type="button"
              class="btn-primary h-14"
              [disabled]="busy()"
              (click)="finished.emit()"
            >
              Oslobodi sto (Završeno)
            </button>
          }
          <button
            type="button"
            class="btn-secondary h-14"
            [disabled]="busy()"
            (click)="confirmingCancel.set(true)"
          >
            Otkaži
          </button>
        }
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationActions {
  private readonly clock = inject(ClockService);

  readonly reservation = input.required<StaffReservation>();
  readonly busy = input.required<boolean>();
  readonly finished = output<void>();
  readonly cancelled = output<void>();

  private readonly reservationId = computed(() => this.reservation().id);
  protected readonly confirmingCancel = linkedSignal(() => {
    this.reservationId();
    return false;
  });
  protected readonly guest = computed(() => guestLabel(this.reservation()));
  protected readonly open = computed(() => isOpen(this.reservation()));
  /** Buduća rezervacija može samo da se otkaže. */
  protected readonly started = computed(
    () =>
      Date.parse(this.reservation().startTime) < this.clock.now() + CURRENT_WINDOW_MINUTES * 60_000,
  );
  protected readonly countdown = computed(() =>
    formatCountdown(Date.parse(this.reservation().expiresAt ?? '') - this.clock.now()),
  );
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly time = formatTime;
}
