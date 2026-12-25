import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ReservationStatus, StaffReservation } from '../../core/models/api.models';
import { formatTime } from '../../core/time/slot';
import { guestLabel, STATUS_LABEL } from './reservation-view';

const STATUS_COLOR: Record<ReservationStatus, string> = {
  HELD: 'text-amber-300',
  CONFIRMED: 'text-rose-300',
  SEATED: 'text-rose-300',
  WALK_IN: 'text-rose-300',
  CANCELLED: 'text-slate-400',
  COMPLETED: 'text-slate-400',
  NO_SHOW: 'text-slate-400',
};

@Component({
  selector: 'app-reservation-list',
  template: `
    <ul class="divide-y divide-slate-800">
      @for (r of reservations(); track r.id) {
        <li>
          <button
            type="button"
            class="grid w-full grid-cols-[3.25rem_1fr_auto] items-center gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-slate-800"
            (click)="picked.emit(r)"
          >
            <span class="text-slate-300 tabular-nums">
              <span class="block font-bold text-white">{{ time(r.startTime) }}</span>
              {{ time(r.endTime) }}
            </span>
            <span class="min-w-0">
              <span class="block truncate font-semibold text-white">{{ guest(r) }}</span>
              <span class="text-sm" [class]="statusColor[r.status]">{{
                statusLabel[r.status]
              }}</span>
            </span>
            <span class="text-right text-sm text-slate-300">
              <span class="block font-bold text-white">Sto {{ r.tableNumber }}</span>
              {{ r.guestCount }} os.
            </span>
          </button>
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationList {
  readonly reservations = input.required<StaffReservation[]>();
  readonly picked = output<StaffReservation>();

  protected readonly time = formatTime;
  protected readonly guest = guestLabel;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusColor = STATUS_COLOR;
}
