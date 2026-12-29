import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatTime } from '../../core/time/slot';
import { ConnectionBadge } from '../../shared/connection-badge';
import { GuestCode } from '../../shared/guest-code';
import { Notice } from '../../shared/notice';
import { FloorMap } from '../floor-plan/floor-map';
import { ZoneTabs } from '../floor-plan/zone-tabs';
import { PosCatalog } from './catalog';
import { Checkout } from './checkout';
import { OrderPanel } from './order-panel';
import { PinPad } from './pin-pad';
import { people } from './pos-view';
import { PosStore } from './pos.store';
import { ReservationGuard } from './reservation-guard';
import { SplitBill } from './split-bill';

@Component({
  selector: 'app-pos-page',
  imports: [
    Checkout,
    ConnectionBadge,
    FloorMap,
    GuestCode,
    Notice,
    OrderPanel,
    PinPad,
    PosCatalog,
    ReservationGuard,
    SplitBill,
    ZoneTabs,
  ],
  providers: [PosStore],
  template: `
    <main
      class="flex flex-col gap-3 p-3 md:h-[calc(100dvh-4.1rem)] lg:h-[calc(100dvh-3.6rem)] md:min-h-[38rem]"
      aria-label="POS Kasa"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p class="text-slate-300">
          Operater: <strong class="text-lg text-white">{{ store.operator() }}</strong>
        </p>
        <app-guest-code [busy]="store.busy()" (searched)="store.findByCode($event)" />
        <button type="button" class="btn-secondary px-4" (click)="store.startSwitching()">
          Promeni radnika (PIN)
        </button>
      </div>
      @if (store.loadError(); as message) {
        <app-notice [message]="message" actionLabel="Pokušaj ponovo" (action)="store.refresh()" />
      }
      @if (store.state()) {
        <div
          class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_20rem] md:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_22rem] xl:grid-rows-1"
        >
          <section
            aria-label="Plan sale"
            class="flex min-h-0 flex-col gap-2 md:max-lg:col-span-2 xl:overflow-y-auto"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <app-zone-tabs
                [zones]="store.zones()"
                [activeId]="store.activeZone()?.id ?? null"
                (selected)="store.selectZone($event)"
              />
              <app-connection-badge [status]="store.connection()" />
            </div>
            @if (store.alertsElsewhere().length > 0 && !store.moving()) {
              <div class="flex flex-wrap gap-2" role="status">
                @for (table of store.alertsElsewhere(); track table.id) {
                  <button
                    type="button"
                    class="min-h-11 rounded-lg bg-amber-400 px-3 font-bold text-slate-950 hover:bg-amber-300"
                    (click)="store.showTable(table)"
                  >
                    Sto {{ table.tableNumber }}: rezervacija u
                    {{ store.alertTimes().get(table.id) }}!
                  </button>
                }
              </div>
            }
            @if (store.unserved().length > 0 && !store.moving()) {
              <div class="flex flex-wrap gap-2" role="status">
                @for (guest of store.unserved(); track guest.id) {
                  <button
                    type="button"
                    class="min-h-11 rounded-lg bg-amber-400 px-3 font-bold text-slate-950 hover:bg-amber-300"
                    (click)="store.showTableOf(guest)"
                  >
                    Proveri sto {{ guest.tableNumber }}: gost je tu od
                    {{ time(guest.checkedInAt!) }}, a nema račun
                  </button>
                }
              </div>
            }
            @if (store.moving(); as reservation) {
              <div
                role="status"
                class="flex items-center justify-between gap-3 rounded-lg bg-amber-950 px-4 py-1 text-amber-100"
              >
                <p>
                  Stolovi u {{ time(reservation.startTime) }}. Izaberi slobodan za rezervaciju ({{
                    reservation.guestName ?? 'gost'
                  }}, {{ people(reservation.guestCount) }}).
                </p>
                <button
                  type="button"
                  class="h-11 px-2 font-semibold underline underline-offset-4"
                  (click)="store.stopMoving()"
                >
                  Otkaži
                </button>
              </div>
            }
            @if (store.transferring()) {
              <div
                role="status"
                class="flex items-center justify-between gap-3 rounded-lg bg-emerald-950 px-4 py-1 text-emerald-100"
              >
                <p>Izaberi slobodan sto za račun stola {{ store.order()?.tableNumber ?? '' }}.</p>
                <button
                  type="button"
                  class="h-11 px-2 font-semibold underline underline-offset-4"
                  (click)="store.stopTransfer()"
                >
                  Otkaži
                </button>
              </div>
            }
            <app-floor-map
              [tables]="store.tables()"
              [fixtures]="store.fixtures()"
              [zoneName]="store.activeZone()?.name ?? ''"
              [partySize]="store.moving()?.guestCount ?? 1"
              [mineId]="store.moving()?.tableId ?? store.selectedTable()?.id ?? null"
              [ready]="!store.moving() || !!store.slotTables()"
              [interactive]="true"
              [staffMode]="true"
              [compact]="true"
              [amounts]="store.moving() ? null : store.amounts()"
              [alerts]="store.moving() ? null : store.alertTimes()"
              (picked)="store.pickTable($event)"
            />
            @if (store.error() && !store.checkingOut() && !store.splitting()) {
              <app-notice
                [message]="store.error()!"
                actionLabel="U redu"
                (action)="store.error.set(null)"
              />
            }
            @if (store.message(); as text) {
              <p role="status" class="font-semibold text-white">{{ text }}</p>
            }
          </section>
          <app-order-panel
            class="rounded-2xl border border-slate-800 bg-slate-900 p-4 lg:max-xl:row-span-2 md:max-lg:order-last xl:order-last"
          />
          <app-pos-catalog aria-label="Artikli" role="region" />
        </div>
      } @else if (!store.loadError()) {
        <div
          class="flex-1 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje kase"
        ></div>
      }
    </main>
    @if (store.guard()) {
      <app-reservation-guard />
    }
    @if (store.checkingOut()) {
      <app-checkout />
    }
    @if (store.splitting()) {
      <app-split-bill />
    }
    @if (store.switching()) {
      <app-pin-pad />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosPage {
  protected readonly store = inject(PosStore);
  protected readonly time = formatTime;
  protected readonly people = people;
}
