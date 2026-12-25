import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSelection } from '../../core/time/slot';
import { Notice } from '../../shared/notice';
import { BookingDrawer } from './booking-drawer';
import { BookingStore } from './booking.store';
import { FloorMap } from './floor-map';
import { FloorPlanStore } from './floor-plan.store';
import { SlotToolbar } from './slot-toolbar';
import { StatusLegend } from './status-legend';
import { ZoneTabs } from './zone-tabs';

const DEFAULT_MAX_PARTY = 8;

@Component({
  selector: 'app-floor-plan-page',
  imports: [RouterLink, Notice, BookingDrawer, FloorMap, SlotToolbar, StatusLegend, ZoneTabs],
  providers: [FloorPlanStore, BookingStore],
  templateUrl: './floor-plan.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FloorPlanPage implements OnInit {
  protected readonly floor = inject(FloorPlanStore);
  protected readonly booking = inject(BookingStore);

  /** Iz rute /restaurants/:slug */
  readonly slug = input.required<string>();

  protected readonly zoneName = computed(
    () => this.floor.zones().find((z) => z.id === this.floor.activeZoneId())?.name ?? '',
  );
  protected readonly maxPartySize = computed(() => {
    const capacities = this.floor.availability()?.tables.map((t) => t.capacity) ?? [];
    return capacities.length > 0 ? Math.max(...capacities) : DEFAULT_MAX_PARTY;
  });
  protected readonly connection = computed(
    () =>
      ({
        online: { label: 'Uživo', color: 'bg-emerald-400' },
        connecting: { label: 'Povezivanje…', color: 'bg-slate-500' },
        offline: { label: 'Veza je prekinuta', color: 'bg-rose-400' },
      })[this.floor.connection()],
  );

  ngOnInit(): void {
    const saved = this.booking.readSaved(this.slug());
    this.floor.open(this.slug(), saved ? toSelection(saved.startTime) : undefined);
  }
}
