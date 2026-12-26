import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthStore } from '../../core/auth/auth.store';
import { Notice } from '../../shared/notice';
import { CategoryList } from './category-list';
import { MenuItemForm } from './menu-item-form';
import { MenuItemRow } from './menu-item-row';
import { MAX_PRICE_RSD } from './menu-numbers';
import { parseWhole } from '../../shared/whole-numbers';
import { MenuStore } from './menu.store';

@Component({
  selector: 'app-menu-page',
  imports: [CategoryList, MenuItemForm, MenuItemRow, Notice],
  providers: [MenuStore],
  template: `
    <main class="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Cenovnik</h1>
      <p class="mt-1 text-slate-400">{{ restaurantName() }}</p>
      <div class="sticky top-0 z-10 bg-slate-950 py-2">
        @if (store.error(); as message) {
          <app-notice
            [message]="message"
            [actionLabel]="store.categories() ? 'U redu' : 'Pokušaj ponovo'"
            (action)="dismiss()"
          />
        }
        <p role="status" class="min-h-6 font-semibold text-white">{{ store.message() }}</p>
      </div>

      @if (store.categories(); as categories) {
        <div
          class="mt-2 grid gap-8 md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]"
        >
          <app-category-list />
          @if (store.selected(); as category) {
            <section [attr.aria-label]="'Artikli: ' + category.name">
              <h2 class="text-lg font-bold break-words text-white">{{ category.name }}</h2>
              <form class="mt-3 flex flex-wrap items-end gap-3" (submit)="add($event, name, price)">
                <div class="min-w-32 flex-1">
                  <label class="field-label" for="new-item">Novi artikal</label>
                  <input
                    #name
                    id="new-item"
                    class="field"
                    maxlength="100"
                    autocomplete="off"
                    placeholder="Naziv"
                  />
                </div>
                <div class="w-24 sm:w-28 md:w-24 lg:w-32">
                  <label class="field-label" for="new-price">Cena (RSD)</label>
                  <input
                    #price
                    id="new-price"
                    class="field text-right tabular-nums"
                    inputmode="numeric"
                    autocomplete="off"
                  />
                </div>
                <button class="btn-primary" [disabled]="store.busy()">Dodaj</button>
                @if (problem(); as message) {
                  <p role="alert" class="w-full text-sm text-rose-300">{{ message }}</p>
                }
              </form>
              @if (category.items.length > 0) {
                <ul class="mt-5 divide-y divide-slate-800 border-y border-slate-800">
                  @for (item of category.items; track item.id) {
                    <li>
                      @if (editing() === item.id) {
                        <app-menu-item-form [item]="item" (closed)="editing.set(null)" />
                      } @else {
                        <app-menu-item-row [item]="item" (edit)="editing.set(item.id)" />
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="mt-6 text-slate-400">
                  Još nema artikala. Upiši naziv i cenu, pa pritisni Enter.
                </p>
              }
            </section>
          } @else {
            <p class="text-slate-400">Dodaj prvu kategoriju, na primer „Kafe“, pa u nju artikle.</p>
          }
        </div>
      } @else if (!store.error()) {
        <p class="mt-6 text-slate-400">Učitavanje cenovnika…</p>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuPage {
  protected readonly store = inject(MenuStore);
  private readonly auth = inject(AuthStore);

  protected readonly restaurantName = computed(() => this.auth.user()?.restaurant.name ?? '');
  protected readonly editing = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);

  constructor() {
    this.store.load();
  }

  protected dismiss(): void {
    this.store.error.set(null);
    if (!this.store.categories()) this.store.load();
  }

  protected add(event: Event, name: HTMLInputElement, price: HTMLInputElement): void {
    event.preventDefault();
    const category = this.store.selected();
    if (!category) return;
    if (!name.value.trim()) {
      this.problem.set('Upiši naziv artikla.');
      return name.focus();
    }
    const priceRsd = parseWhole(price.value, MAX_PRICE_RSD);
    if (priceRsd === null) {
      // Enter posle naziva samo prelazi na cenu.
      this.problem.set(price.value.trim() ? 'Cena mora biti ceo broj dinara.' : null);
      return price.focus();
    }
    this.problem.set(null);
    this.store.addItem({ categoryId: category.id, name: name.value.trim(), priceRsd }, () => {
      name.value = '';
      price.value = '';
      name.focus();
    });
  }
}
