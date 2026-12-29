import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Drawer } from '../../shared/drawer';
import { ReservationActions } from './reservation-actions';
import { StaffStore } from './staff.store';
import { WalkInForm } from './walk-in-form';

@Component({
  selector: 'app-table-actions',
  imports: [Drawer, ReservationActions, WalkInForm],
  template: `
    @if (store.selectedTable(); as table) {
      <app-drawer
        [heading]="'Sto ' + table.tableNumber"
        [subheading]="'Broj mesta: ' + table.capacity"
        [busy]="store.busy()"
        (closed)="store.closePanel()"
      >
        @if (store.selectedReservation(); as reservation) {
          <app-reservation-actions
            [reservation]="reservation"
            [following]="store.followingReservation()"
            [closesAt]="store.closesAt()"
            [busy]="store.busy()"
            (arrived)="store.checkIn(reservation)"
            (missed)="store.noShow(reservation)"
            (extended)="store.extend(reservation, $event)"
            (finished)="store.finish(reservation)"
            (cancelled)="store.cancel(reservation)"
          />
        } @else if (table.status === 'FREE') {
          <app-walk-in-form
            [table]="table"
            [next]="store.nextReservation()"
            [hours]="store.hours()"
            [busy]="store.busy()"
            (seated)="store.seatWalkIn(table, $event.guestCount, $event.durationMinutes)"
          />
        } @else if (table.status === 'OCCUPIED' && !table.occupiedUntil) {
          <p class="mt-6 text-slate-300">
            Sto je otvoren u kasi. Oslobodiće se sam kada ga tamo zatvoriš.
          </p>
        } @else {
          <p role="status" class="mt-6 text-slate-300">Učitavanje podataka o stolu…</p>
        }
        @if (store.actionError(); as message) {
          <p role="alert" class="mt-5 text-rose-300">{{ message }}</p>
        }
      </app-drawer>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableActions {
  protected readonly store = inject(StaffStore);
}
