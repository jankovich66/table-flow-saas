import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MenuCategory } from '../../core/models/api.models';
import { formatWhole } from '../../shared/whole-numbers';
import { isOffered } from '../menu/menu-numbers';
import { searchMenu } from './pos-view';
import { PosStore } from './pos.store';

@Component({
  selector: 'app-pos-catalog',
  template: `
    <div class="flex h-full min-h-0 flex-col gap-3">
      <input
        type="search"
        class="field shrink-0"
        aria-label="Pretraga artikala"
        placeholder="Pretraži artikle"
        autocomplete="off"
        [value]="query()"
        (input)="query.set($any($event.target).value)"
      />
      @if (!searching()) {
        <div
          class="flex shrink-0 gap-2 overflow-x-auto pb-1 [scrollbar-width:thin] xl:flex-wrap"
          role="group"
          aria-label="Kategorije"
        >
          @for (category of menu(); track category.id) {
            <button
              type="button"
              class="h-12 rounded-lg px-4 font-semibold whitespace-nowrap transition-colors"
              [class]="
                category.id === active()?.id
                  ? 'bg-slate-100 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              "
              [attr.aria-pressed]="category.id === active()?.id"
              (click)="chosen.set(category.id)"
            >
              {{ category.name }}
            </button>
          }
        </div>
      }
      <div class="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
          @for (item of items(); track item.id) {
            <button
              type="button"
              class="flex min-h-22 touch-manipulation flex-col justify-between gap-2 rounded-xl bg-slate-800 p-3 text-left transition-colors hover:bg-slate-700 active:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-45"
              [disabled]="!store.order() || !offered(item)"
              (click)="store.addItem(item)"
            >
              <span class="leading-snug font-semibold break-words text-white">{{ item.name }}</span>
              <span class="flex w-full flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span class="font-bold text-emerald-300 tabular-nums">{{
                  whole(item.priceRsd)
                }}</span>
                @if (!offered(item)) {
                  <span class="text-rose-300">Nema</span>
                } @else if (item.trackStock) {
                  <span class="text-slate-300 tabular-nums"
                    >još {{ whole(item.stockQuantity ?? 0) }}</span
                  >
                }
              </span>
            </button>
          } @empty {
            <p class="col-span-full py-4 text-slate-400">
              @if (searching()) {
                Nema artikla „{{ query().trim() }}“.
              } @else if (menu().length === 0) {
                Cenovnik je prazan. Administrator ga popunjava na strani Cenovnik.
              } @else {
                U ovoj kategoriji nema artikala.
              }
            </p>
          }
        </div>
      </div>
    </div>
  `,
  host: { class: 'block min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosCatalog {
  protected readonly store = inject(PosStore);
  protected readonly query = signal('');
  protected readonly chosen = signal<string | null>(null);
  protected readonly offered = isOffered;
  protected readonly whole = formatWhole;

  protected readonly menu = computed(() => this.store.state()?.menu ?? []);
  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly active = computed<MenuCategory | null>(
    () => this.menu().find(({ id }) => id === this.chosen()) ?? this.menu()[0] ?? null,
  );
  protected readonly items = computed(() =>
    this.searching() ? searchMenu(this.menu(), this.query()) : (this.active()?.items ?? []),
  );
}
