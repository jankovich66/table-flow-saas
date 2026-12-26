import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MenuItem } from '../../core/models/api.models';
import { isOffered, isSoldOut, MAX_PRICE_RSD, MAX_STOCK } from './menu-numbers';
import { formatWhole, parseWhole } from '../../shared/whole-numbers';
import { MenuStore } from './menu.store';

/** Red artikla: cena, zalihe i dostupnost se menjaju na licu mesta. */
@Component({
  selector: 'app-menu-item-row',
  template: `
    @let it = item();
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div class="min-w-40 flex-1">
        <p class="font-semibold break-words text-white">{{ it.name }}</p>
        @if (it.sku) {
          <p class="text-sm break-all text-slate-400">Šifra {{ it.sku }}</p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        @if (it.trackStock) {
          <label class="flex items-center gap-2 text-sm text-slate-400">
            Zaliha
            <input
              #stock
              class="field w-20 text-right tabular-nums"
              inputmode="numeric"
              autocomplete="off"
              [attr.aria-label]="'Zaliha: ' + it.name"
              [attr.aria-invalid]="problem() === 'stock'"
              [value]="format(it.stockQuantity ?? 0)"
              (focus)="stock.select()"
              (keydown.enter)="stock.blur()"
              (change)="saveStock(stock)"
            />
          </label>
        }
        <label class="flex items-center gap-2 text-sm text-slate-400">
          <input
            #price
            class="field w-28 text-right font-semibold tabular-nums"
            inputmode="numeric"
            autocomplete="off"
            [attr.aria-label]="'Cena u dinarima: ' + it.name"
            [attr.aria-invalid]="problem() === 'price'"
            [value]="format(it.priceRsd)"
            (focus)="price.select()"
            (keydown.enter)="price.blur()"
            (change)="savePrice(price)"
          />
          RSD
        </label>
        <button
          type="button"
          role="switch"
          class="flex h-11 w-44 items-center gap-3 rounded-lg text-sm font-semibold disabled:cursor-not-allowed"
          [class]="offered() ? 'text-emerald-300' : 'text-rose-300'"
          [disabled]="soldOut()"
          [attr.aria-checked]="offered()"
          [attr.aria-label]="'Dostupno: ' + it.name"
          (click)="store.updateItem(it, { isAvailable: !it.isAvailable })"
        >
          <span
            class="relative h-6 w-11 shrink-0 rounded-full transition-colors"
            [class]="offered() ? 'bg-emerald-500' : 'bg-slate-700'"
          >
            <span
              class="absolute top-1 left-1 size-4 rounded-full bg-white transition-transform"
              [class.translate-x-5]="offered()"
            ></span>
          </span>
          {{ offered() ? 'Dostupno' : 'Nema na stanju' }}
        </button>
        <button
          type="button"
          class="h-11 rounded-lg px-3 font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          [attr.aria-label]="'Izmeni: ' + it.name"
          (click)="edit.emit()"
        >
          Izmeni
        </button>
      </div>
      @if (problem(); as field) {
        <p role="alert" class="w-full text-sm text-rose-300">
          {{
            field === 'price'
              ? 'Cena mora biti ceo broj dinara. Vraćena je prethodna.'
              : 'Zaliha mora biti ceo broj. Vraćena je prethodna.'
          }}
        </p>
      }
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuItemRow {
  protected readonly store = inject(MenuStore);
  readonly item = input.required<MenuItem>();
  readonly edit = output<void>();

  protected readonly format = formatWhole;
  protected readonly offered = computed(() => isOffered(this.item()));
  protected readonly soldOut = computed(() => isSoldOut(this.item()));
  protected readonly problem = signal<'price' | 'stock' | null>(null);

  protected savePrice(input: HTMLInputElement): void {
    const priceRsd = parseWhole(input.value, MAX_PRICE_RSD);
    this.problem.set(priceRsd === null ? 'price' : null);
    if (priceRsd !== null && priceRsd !== this.item().priceRsd) {
      this.store.updateItem(this.item(), { priceRsd });
    }
    input.value = formatWhole(priceRsd ?? this.item().priceRsd);
  }

  protected saveStock(input: HTMLInputElement): void {
    const stockQuantity = parseWhole(input.value, MAX_STOCK);
    this.problem.set(stockQuantity === null ? 'stock' : null);
    if (stockQuantity !== null && stockQuantity !== this.item().stockQuantity) {
      this.store.updateItem(this.item(), { stockQuantity });
    }
    input.value = formatWhole(stockQuantity ?? this.item().stockQuantity ?? 0);
  }
}
