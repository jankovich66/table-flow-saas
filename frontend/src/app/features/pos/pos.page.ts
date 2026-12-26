import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConnectionBadge } from '../../shared/connection-badge';
import { Notice } from '../../shared/notice';
import { FloorMap } from '../floor-plan/floor-map';
import { ZoneTabs } from '../floor-plan/zone-tabs';
import { PosCatalog } from './catalog';
import { Checkout } from './checkout';
import { OrderPanel } from './order-panel';
import { PosStore } from './pos.store';

@Component({
  selector: 'app-pos-page',
  imports: [Checkout, ConnectionBadge, FloorMap, Notice, OrderPanel, PosCatalog, ZoneTabs],
  providers: [PosStore],
  template: `
    <main
      class="flex flex-col gap-3 p-3 md:h-[calc(100dvh-3.6rem)] md:min-h-[38rem]"
      aria-label="POS Kasa"
    >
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
              [partySize]="1"
              [mineId]="store.selectedTable()?.id ?? null"
              [ready]="true"
              [interactive]="true"
              [staffMode]="true"
              [compact]="true"
              [amounts]="store.amounts()"
              (picked)="store.pickTable($event)"
            />
            @if (store.error() && !store.checkingOut()) {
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
    @if (store.checkingOut()) {
      <app-checkout />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosPage {
  protected readonly store = inject(PosStore);
}
