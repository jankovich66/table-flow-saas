import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MenuItem } from '../../core/models/api.models';
import { MAX_PRICE_RSD, MAX_STOCK } from './menu-numbers';
import { formatWhole, parseWhole } from '../../shared/whole-numbers';
import { MenuStore } from './menu.store';

const text = () => new FormControl('', { nonNullable: true });

/** Sva polja postojećeg artikla; ništa se ne menja pre dugmeta „Sačuvaj“. */
@Component({
  selector: 'app-menu-item-form',
  imports: [ReactiveFormsModule],
  template: `
    <form
      class="my-3 rounded-lg bg-slate-900 p-4"
      [formGroup]="form"
      [attr.aria-label]="'Izmena artikla: ' + item().name"
      (ngSubmit)="save()"
    >
      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label class="field-label" for="item-name">Naziv</label>
          <input
            id="item-name"
            class="field"
            maxlength="100"
            autocomplete="off"
            formControlName="name"
          />
        </div>
        <div>
          <label class="field-label" for="item-price">Cena (RSD)</label>
          <input
            id="item-price"
            class="field"
            inputmode="numeric"
            autocomplete="off"
            formControlName="price"
          />
        </div>
        <div>
          <label class="field-label" for="item-category">Kategorija</label>
          <select id="item-category" class="field" formControlName="categoryId">
            @for (category of store.categories(); track category.id) {
              <option [value]="category.id">{{ category.name }}</option>
            }
          </select>
        </div>
        <div>
          <label class="field-label" for="item-sku">Šifra (opciono)</label>
          <input
            id="item-sku"
            class="field"
            maxlength="40"
            autocomplete="off"
            formControlName="sku"
          />
        </div>
        <label class="flex min-h-11 items-center gap-3 self-end text-slate-200">
          <input type="checkbox" class="size-5 accent-emerald-500" formControlName="trackStock" />
          Prati zalihe
        </label>
        @if (form.controls.trackStock.value) {
          <div>
            <label class="field-label" for="item-stock">Trenutno na stanju</label>
            <input
              id="item-stock"
              class="field"
              inputmode="numeric"
              autocomplete="off"
              formControlName="stock"
            />
          </div>
        }
      </div>
      @if (problem(); as message) {
        <p role="alert" class="mt-3 text-rose-300">{{ message }}</p>
      }
      <div class="mt-4 flex flex-wrap items-center gap-3">
        @if (removing()) {
          <span role="alert" class="text-slate-200">Obrisati artikal iz cenovnika?</span>
          <button
            type="button"
            class="inline-flex h-11 items-center rounded-lg bg-rose-600 px-4 font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
            [disabled]="store.busy()"
            (click)="store.removeItem(item())"
          >
            Da, obriši
          </button>
          <button type="button" class="btn-secondary" (click)="removing.set(false)">Ne</button>
        } @else {
          <button class="btn-primary" [disabled]="saving()">Sačuvaj</button>
          <button type="button" class="btn-secondary" (click)="closed.emit()">Otkaži</button>
          <button
            type="button"
            class="ml-auto h-11 rounded-lg px-3 font-semibold text-rose-200 transition-colors hover:bg-rose-950"
            [disabled]="saving()"
            (click)="removing.set(true)"
          >
            Obriši artikal
          </button>
        }
      </div>
    </form>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuItemForm implements OnInit {
  protected readonly store = inject(MenuStore);
  readonly item = input.required<MenuItem>();
  readonly closed = output<void>();

  protected readonly form = new FormGroup({
    name: text(),
    price: text(),
    categoryId: text(),
    sku: text(),
    trackStock: new FormControl(false, { nonNullable: true }),
    stock: text(),
  });
  protected readonly problem = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly removing = signal(false);

  ngOnInit(): void {
    const { name, priceRsd, categoryId, sku, trackStock, stockQuantity } = this.item();
    this.form.setValue({
      name,
      price: formatWhole(priceRsd),
      categoryId,
      sku: sku ?? '',
      trackStock,
      stock: stockQuantity === null ? '' : formatWhole(stockQuantity),
    });
  }

  protected save(): void {
    if (this.saving()) return;
    const { name, price, categoryId, sku, trackStock, stock } = this.form.getRawValue();
    const priceRsd = parseWhole(price, MAX_PRICE_RSD);
    const stockQuantity = parseWhole(stock, MAX_STOCK);
    if (!name.trim()) return this.problem.set('Upiši naziv artikla.');
    if (priceRsd === null) return this.problem.set('Cena mora biti ceo broj dinara.');
    if (trackStock && stockQuantity === null) {
      return this.problem.set('Upiši koliko je trenutno na stanju.');
    }
    this.problem.set(null);
    this.saving.set(true);
    this.store.updateItem(
      this.item(),
      {
        name: name.trim(),
        priceRsd,
        categoryId,
        sku: sku.trim() || null,
        trackStock,
        // Kada se zalihe ne prate, na serveru ostaje poslednja količina.
        ...(trackStock && { stockQuantity }),
      },
      (saved) => {
        this.saving.set(false);
        if (saved) this.closed.emit();
      },
    );
  }
}
