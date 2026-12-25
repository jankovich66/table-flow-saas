import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { errorMessage } from '../../core/api/api-error';
import { RestaurantsApi } from '../../core/api/restaurants.api';
import { Restaurant, VenueType } from '../../core/models/api.models';
import { Notice } from '../../shared/notice';
import { RestaurantCard } from './restaurant-card';
import { filterRestaurants } from './restaurant-filter';

@Component({
  selector: 'app-restaurant-list-page',
  imports: [Notice, RestaurantCard],
  template: `
    <main class="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
      <h1 class="text-3xl font-extrabold tracking-tight text-balance text-white sm:text-4xl">
        Izaberi lokal, pa svoj sto
      </h1>
      <p class="mt-3 max-w-2xl text-lg text-pretty text-slate-400">
        Rezerviši tačno onaj sto koji želiš, ili pogledaj gde upravo sada ima mesta.
      </p>

      <div
        class="mt-8 flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-slate-900 p-1"
        role="group"
        aria-label="Vrsta lokala"
      >
        @for (tab of tabs; track tab.label) {
          <button
            type="button"
            [attr.aria-pressed]="tab.value === venueType()"
            class="h-10 rounded-md px-4 font-semibold whitespace-nowrap transition-colors"
            [class]="
              tab.value === venueType()
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-white'
            "
            (click)="venueType.set(tab.value)"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      <div class="mt-5 grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div>
          <label for="search" class="field-label">Pretraga</label>
          <input
            id="search"
            type="search"
            class="field"
            placeholder="Naziv, adresa ili kuhinja"
            [value]="search()"
            (input)="search.set(searchInput.value)"
            #searchInput
          />
        </div>
        <div>
          <label for="city" class="field-label">Grad</label>
          <select id="city" class="field" (change)="city.set(citySelect.value)" #citySelect>
            <option value="">Svi gradovi</option>
            @for (name of cities(); track name) {
              <option [value]="name" [selected]="name === city()">{{ name }}</option>
            }
          </select>
        </div>
      </div>

      <div class="mt-8">
        @if (error(); as message) {
          <app-notice [message]="message" actionLabel="Pokušaj ponovo" (action)="load()" />
        } @else if (restaurants() === null) {
          <div class="grid gap-5 md:grid-cols-2" role="status" aria-label="Učitavanje lokala">
            @for (i of [1, 2]; track i) {
              <div class="h-96 animate-pulse rounded-2xl bg-slate-900"></div>
            }
          </div>
        } @else {
          <ul class="grid gap-5 md:grid-cols-2">
            @for (restaurant of filtered(); track restaurant.id) {
              <li><app-restaurant-card [restaurant]="restaurant" /></li>
            } @empty {
              <li class="text-slate-400 md:col-span-2">
                Nema lokala za ovu pretragu.
                <button
                  type="button"
                  class="font-semibold text-slate-100 underline underline-offset-4"
                  (click)="clearFilters()"
                >
                  Prikaži sve
                </button>
              </li>
            }
          </ul>
        }
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantListPage {
  private readonly api = inject(RestaurantsApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly restaurants = signal<Restaurant[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly city = signal('');
  protected readonly venueType = signal<VenueType | null>(null);
  protected readonly tabs: { value: VenueType | null; label: string }[] = [
    { value: null, label: 'Svi lokali' },
    { value: 'RESTAURANT', label: 'Restorani' },
    { value: 'CAFE', label: 'Kafići' },
  ];

  protected readonly cities = computed(() =>
    [...new Set((this.restaurants() ?? []).map((r) => r.city))].sort((a, b) =>
      a.localeCompare(b, 'sr-Latn'),
    ),
  );
  protected readonly filtered = computed(() =>
    filterRestaurants(this.restaurants() ?? [], this.search(), this.city(), this.venueType()),
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (restaurants) => this.restaurants.set(restaurants),
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }

  protected clearFilters(): void {
    this.search.set('');
    this.city.set('');
    this.venueType.set(null);
  }
}
