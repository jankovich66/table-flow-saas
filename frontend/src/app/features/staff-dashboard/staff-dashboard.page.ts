import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ClockService } from '../../core/time/clock.service';
import { formatLongDate, formatTime } from '../../core/time/slot';
import { ConnectionBadge } from '../../shared/connection-badge';
import { GuestCode } from '../../shared/guest-code';
import { Notice } from '../../shared/notice';
import { FloorMap } from '../floor-plan/floor-map';
import { StatusLegend } from '../floor-plan/status-legend';
import { ZoneTabs } from '../floor-plan/zone-tabs';
import { ReservationList } from './reservation-list';
import { StaffStore } from './staff.store';
import { TableActions } from './table-actions';

@Component({
  selector: 'app-staff-dashboard-page',
  imports: [
    ConnectionBadge,
    FloorMap,
    GuestCode,
    Notice,
    ReservationList,
    StatusLegend,
    TableActions,
    ZoneTabs,
  ],
  providers: [StaffStore],
  template: `
    <main class="px-4 py-5 sm:px-6">
      <header class="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {{ store.restaurant?.name }}
          </h1>
          <p class="mt-1 text-slate-400">{{ today() }}</p>
        </div>
        <p class="text-4xl font-extrabold text-white tabular-nums">{{ clockTime() }}</p>
      </header>
      @if (!liveOnly()) {
        <app-guest-code
          class="mt-4 block"
          [busy]="store.busy()"
          (searched)="store.findByCode($event)"
        />
      }
      @if (store.codeError(); as message) {
        <app-notice
          class="mt-3"
          [message]="message"
          actionLabel="U redu"
          (action)="store.codeError.set(null)"
        />
      }

      @if (store.loadError(); as message) {
        <app-notice
          class="mt-5 block"
          [message]="message"
          actionLabel="Pokušaj ponovo"
          (action)="store.refresh()"
        />
      }

      @if (store.availability(); as loaded) {
        <div class="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section class="space-y-4" aria-label="Plan sale">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <app-zone-tabs
                [zones]="store.zones()"
                [activeId]="store.activeZoneId()"
                (selected)="store.selectZone($event)"
              />
              <div class="flex items-center gap-5">
                <p class="text-sm text-slate-300">
                  Slobodno {{ store.freeCount() }} od {{ loaded.tables.length }}
                </p>
                <app-connection-badge [status]="store.connection()" />
              </div>
            </div>
            @if (loaded.posDelayed) {
              <p role="status" class="text-sm text-amber-200">
                Kasa se ne javlja, pa zauzeće možda kasni. Proveri da li na njenom računaru radi
                program Most.
              </p>
            }
            <app-floor-map
              [tables]="store.tables()"
              [fixtures]="store.fixtures()"
              [zoneName]="zoneName()"
              [partySize]="1"
              [mineId]="store.selectedTable()?.id ?? null"
              [ready]="true"
              [interactive]="!store.busy()"
              [staffMode]="true"
              (picked)="store.selectTable($event)"
            />
            <div class="flex flex-wrap items-center justify-between gap-3">
              <app-status-legend [liveOnly]="liveOnly()" />
              <p role="status" class="font-semibold text-white">{{ store.message() }}</p>
            </div>
          </section>

          <section aria-labelledby="today-title">
            <h2 id="today-title" class="text-lg font-bold text-white">
              {{ liveOnly() ? 'Današnji gosti' : 'Današnje rezervacije' }}
            </h2>
            @if (store.groups().active.length > 0) {
              <app-reservation-list
                class="mt-2 block"
                [reservations]="store.groups().active"
                (picked)="store.selectReservation($event)"
              />
            } @else {
              <p class="mt-3 text-slate-400">
                {{
                  liveOnly()
                    ? 'Trenutno nema gostiju za stolom.'
                    : 'Nema više rezervacija za danas.'
                }}
              </p>
            }
            @if (store.groups().past.length > 0) {
              <details class="mt-4">
                <summary class="cursor-pointer py-2 font-semibold text-slate-300">
                  Završene i prošle ({{ store.groups().past.length }})
                </summary>
                <app-reservation-list
                  [reservations]="store.groups().past"
                  (picked)="store.selectReservation($event)"
                />
              </details>
            }
          </section>
        </div>
      } @else if (!store.loadError()) {
        <div
          class="mt-5 aspect-[8/5] max-h-[70dvh] w-full animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje plana sale"
        ></div>
      }
    </main>
    <app-table-actions />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffDashboardPage {
  protected readonly store = inject(StaffStore);
  private readonly clock = inject(ClockService);

  private readonly nowIso = computed(() => new Date(this.clock.now()).toISOString());
  protected readonly clockTime = computed(() => formatTime(this.nowIso()));
  protected readonly today = computed(() => formatLongDate(this.nowIso()));
  protected readonly liveOnly = computed(() => this.store.hours()?.bookingMode === 'LIVE_ONLY');
  protected readonly zoneName = computed(
    () => this.store.zones().find((z) => z.id === this.store.activeZoneId())?.name ?? '',
  );
}
