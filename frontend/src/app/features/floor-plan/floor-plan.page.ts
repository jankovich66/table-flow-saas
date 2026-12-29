import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClockService } from '../../core/time/clock.service';
import { toSelection } from '../../core/time/slot';
import { ConnectionBadge } from '../../shared/connection-badge';
import { Notice } from '../../shared/notice';
import { RestaurantImage } from '../../shared/restaurant-image';
import { BookingDrawer } from './booking-drawer';
import { BookingStore } from './booking.store';
import { FloorMap } from './floor-map';
import { FloorPlanStore } from './floor-plan.store';
import { closedNotice, LiveSummary } from './live-summary';
import { SlotToolbar } from './slot-toolbar';
import { StatusLegend } from './status-legend';
import { ZoneTabs } from './zone-tabs';

const DEFAULT_MAX_PARTY = 8;

@Component({
  selector: 'app-floor-plan-page',
  imports: [
    RouterLink,
    ConnectionBadge,
    Notice,
    BookingDrawer,
    FloorMap,
    LiveSummary,
    RestaurantImage,
    SlotToolbar,
    StatusLegend,
    ZoneTabs,
  ],
  providers: [FloorPlanStore, BookingStore],
  templateUrl: './floor-plan.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FloorPlanPage implements OnInit {
  protected readonly floor = inject(FloorPlanStore);
  protected readonly booking = inject(BookingStore);
  private readonly clock = inject(ClockService);

  /** Iz rute /restaurants/:slug */
  readonly slug = input.required<string>();

  protected readonly zoneName = computed(
    () => this.floor.zones().find((z) => z.id === this.floor.activeZoneId())?.name ?? '',
  );
  /** Lokal bez rezervacija upravo prima goste. */
  protected readonly open = computed(() => {
    const restaurant = this.floor.restaurant();
    return this.floor.live() && !!restaurant && !closedNotice(restaurant, this.clock.now());
  });
  /** Kasa lokala ćuti; važi samo za danas i dok lokal radi. */
  protected readonly posDelayed = computed(() => {
    const loaded = this.floor.availability();
    if (!loaded?.posDelayed) return false;
    const now = this.clock.now();
    const today = this.floor.live() || this.floor.slot().date === toSelection(new Date(now)).date;
    return today && !closedNotice(loaded.restaurant, now);
  });
  protected readonly maxPartySize = computed(() => {
    const capacities = this.floor.availability()?.tables.map((t) => t.capacity) ?? [];
    return capacities.length > 0 ? Math.max(...capacities) : DEFAULT_MAX_PARTY;
  });

  ngOnInit(): void {
    const saved = this.booking.readSaved(this.slug());
    this.floor.open(this.slug(), saved ? toSelection(saved.startTime) : undefined);
  }
}
