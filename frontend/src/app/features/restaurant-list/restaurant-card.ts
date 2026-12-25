import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Restaurant } from '../../core/models/api.models';
import { RestaurantImage } from '../../shared/restaurant-image';

@Component({
  selector: 'app-restaurant-card',
  imports: [RestaurantImage, RouterLink],
  template: `
    @let r = restaurant();
    <a
      [routerLink]="['/restaurants', r.slug]"
      class="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 transition duration-200 hover:-translate-y-0.5 hover:border-slate-600"
    >
      <app-restaurant-image class="aspect-[5/2] w-full" [name]="r.name" [imageUrl]="r.imageUrl" />
      <div class="flex flex-1 flex-col p-6">
        <h2 class="text-xl font-bold text-white">{{ r.name }}</h2>
        @if (liveOnly()) {
          <p class="mt-2 flex items-center gap-2 font-semibold text-emerald-300">
            <span class="size-2.5 rounded-full bg-emerald-400"></span>Uživo slobodni stolovi
          </p>
        } @else {
          <p class="mt-2 font-semibold text-sky-300">Prima rezervacije</p>
        }
        <p class="mt-2 text-slate-300">{{ r.address }}, {{ r.city }}</p>
        @if (r.description) {
          <p class="mt-4 text-pretty text-slate-400">{{ r.description }}</p>
        }
        <div class="mt-auto flex items-center justify-between gap-4 pt-6">
          <span class="text-slate-300 tabular-nums">{{ r.openingTime }}–{{ r.closingTime }}</span>
          <span
            class="font-semibold text-slate-100 underline decoration-slate-600 underline-offset-4 transition-colors group-hover:decoration-slate-100"
            >{{ liveOnly() ? 'Pogledaj salu uživo' : 'Izaberi sto' }}</span
          >
        </div>
      </div>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantCard {
  readonly restaurant = input.required<Restaurant>();
  protected readonly liveOnly = computed(() => this.restaurant().bookingMode === 'LIVE_ONLY');
}
