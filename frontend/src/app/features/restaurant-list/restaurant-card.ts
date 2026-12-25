import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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
        <p class="mt-1 text-slate-300">{{ r.address }}, {{ r.city }}</p>
        @if (r.description) {
          <p class="mt-4 text-pretty text-slate-400">{{ r.description }}</p>
        }
        <div class="mt-auto flex items-center justify-between gap-4 pt-6">
          <span class="text-slate-300 tabular-nums">{{ r.openingTime }}–{{ r.closingTime }}</span>
          <span
            class="font-semibold text-slate-100 underline decoration-slate-600 underline-offset-4 transition-colors group-hover:decoration-slate-100"
            >Izaberi sto</span
          >
        </div>
      </div>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantCard {
  readonly restaurant = input.required<Restaurant>();
}
