import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FloorZone, Restaurant, TableAvailability } from '../../core/models/api.models';
import { ClockService } from '../../core/time/clock.service';
import { checkOpeningHours, nextOpening } from '../../core/time/opening-hours';
import { formatTime, toSelection } from '../../core/time/slot';

const MINUTE_MS = 60_000;

export interface LiveSummaryData {
  free: number;
  total: number;
  zones: { name: string; free: number }[];
  /** Kada se prvi zauzet sto okvirno oslobađa; null ako nijedan nije zauzet. */
  nextFreeAt: string | null;
}

export function summarize(zones: FloorZone[], tables: TableAvailability[]): LiveSummaryData {
  const free = tables.filter((t) => t.status === 'FREE');
  const ends = tables.flatMap((t) => (t.status !== 'FREE' && t.occupiedUntil) || []);
  return {
    free: free.length,
    total: tables.length,
    zones: zones.map(({ id, name }) => ({
      name,
      free: free.filter((t) => t.zoneId === id).length,
    })),
    nextFreeAt: ends.length > 0 ? ends.reduce((a, b) => (a < b ? a : b)) : null,
  };
}

/** Zašto lokal sada ne prima goste, ili null ako prima. */
export function closedNotice(restaurant: Restaurant, now: number): string | null {
  const instant = new Date(now);
  const problem = checkOpeningHours(restaurant, instant, instant);
  if (problem === 'last-seating') {
    return `Poslednji prijem gostiju je bio u ${restaurant.lastSeatingTime}.`;
  }
  if (problem !== 'closed') return null;
  const opening = nextOpening(restaurant, instant);
  if (!opening) return 'Lokal je sada zatvoren.';
  const today = toSelection(instant).date === toSelection(opening).date;
  return `Lokal je sada zatvoren. Otvara se ${today ? 'danas' : 'sutra'} u ${restaurant.openingTime}.`;
}

/** Koliko mesta ima u ovom trenutku. */
@Component({
  selector: 'app-live-summary',
  template: `
    @if (notice(); as text) {
      <p role="status" class="rounded-lg bg-amber-950 px-4 py-3 text-amber-100">{{ text }}</p>
    } @else {
      @let data = summary();
      <div role="status" class="flex flex-wrap items-baseline gap-x-8 gap-y-2">
        <p class="text-2xl font-extrabold text-white tabular-nums sm:text-3xl">
          Slobodno sada:
          <span [class]="data.free > 0 ? 'text-emerald-300' : 'text-rose-300'">{{
            data.free
          }}</span>
          od {{ data.total }}
        </p>
        @if (data.zones.length > 1) {
          <p class="text-slate-300 tabular-nums">
            @for (zone of data.zones; track zone.name) {
              <span class="mr-4 whitespace-nowrap">{{ zone.name }}: {{ zone.free }}</span>
            }
          </p>
        }
      </div>
      @if (data.nextFreeAt; as time) {
        <p class="mt-1 text-slate-400">
          Prvi zauzet sto se oslobađa oko {{ format(time) }}. Vreme je okvirno.
        </p>
      }
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveSummary {
  private readonly clock = inject(ClockService);

  readonly restaurant = input.required<Restaurant>();
  readonly zones = input.required<FloorZone[]>();
  readonly tables = input.required<TableAvailability[]>();

  private readonly minute = computed(() => Math.floor(this.clock.now() / MINUTE_MS) * MINUTE_MS);
  protected readonly notice = computed(() => closedNotice(this.restaurant(), this.minute()));
  protected readonly summary = computed(() => summarize(this.zones(), this.tables()));
  protected readonly format = formatTime;
}
