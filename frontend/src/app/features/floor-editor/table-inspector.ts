import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TableShape } from '../../core/models/api.models';
import { DraftTable, TableChange } from './draft';
import { MAX_CAPACITY, MAX_TABLE_SIZE, MIN_TABLE_SIZE } from './layout-geometry';

@Component({
  selector: 'app-table-inspector',
  template: `
    @let t = table();
    <h2 class="text-xl font-bold text-white">Sto {{ t.tableNumber }}</h2>

    @if (problems().length > 0) {
      <ul role="alert" class="mt-4 space-y-1 rounded-lg bg-rose-950 px-4 py-3 text-rose-100">
        @for (problem of problems(); track problem) {
          <li>{{ problem }}</li>
        }
      </ul>
    }

    <fieldset class="mt-5 space-y-5" [disabled]="disabled()">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label for="table-number" class="field-label">Broj stola</label>
          <input
            #number
            id="table-number"
            type="number"
            class="field"
            min="1"
            max="999"
            [value]="t.tableNumber"
            (change)="commit(number, 'tableNumber')"
          />
        </div>
        <div>
          <label for="table-capacity" class="field-label">Broj mesta</label>
          <select
            #capacity
            id="table-capacity"
            class="field"
            (change)="changed.emit({ capacity: +capacity.value })"
          >
            @for (count of capacities; track count) {
              <option [value]="count" [selected]="count === t.capacity">{{ count }}</option>
            }
          </select>
        </div>
      </div>

      <div role="group" aria-labelledby="shape-label">
        <span id="shape-label" class="field-label">Oblik</span>
        <div class="grid grid-cols-2 gap-2">
          @for (option of shapes; track option.value) {
            <button
              type="button"
              class="h-11 rounded-lg border font-semibold transition-colors"
              [class]="choice(option.value === t.shape)"
              [attr.aria-pressed]="option.value === t.shape"
              (click)="changed.emit({ shape: option.value })"
            >
              {{ option.label }}
            </button>
          }
        </div>
      </div>

      @if (t.shape === 'ROUND') {
        <div>
          <label for="table-diameter" class="field-label">Prečnik</label>
          <input
            #diameter
            id="table-diameter"
            type="number"
            class="field"
            step="10"
            [min]="minSize"
            [max]="maxSize"
            [value]="t.width"
            (change)="commit(diameter, 'width')"
          />
        </div>
      } @else {
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label for="table-width" class="field-label">Širina</label>
            <input
              #width
              id="table-width"
              type="number"
              class="field"
              step="10"
              [min]="minSize"
              [max]="maxSize"
              [value]="t.width"
              (change)="commit(width, 'width')"
            />
          </div>
          <div>
            <label for="table-height" class="field-label">Visina</label>
            <input
              #height
              id="table-height"
              type="number"
              class="field"
              step="10"
              [min]="minSize"
              [max]="maxSize"
              [value]="t.height"
              (change)="commit(height, 'height')"
            />
          </div>
        </div>
        <div role="group" aria-labelledby="rotation-label">
          <span id="rotation-label" class="field-label">Rotacija</span>
          <div class="grid grid-cols-3 gap-2">
            @for (angle of rotations; track angle) {
              <button
                type="button"
                class="h-11 rounded-lg border font-semibold tabular-nums transition-colors"
                [class]="choice(angle === t.rotation)"
                [attr.aria-pressed]="angle === t.rotation"
                (click)="changed.emit({ rotation: angle })"
              >
                {{ angle }}°
              </button>
            }
          </div>
        </div>
      }

      <button
        type="button"
        class="h-11 w-full rounded-lg border border-rose-500/50 font-semibold text-rose-200 transition-colors hover:bg-rose-950 disabled:opacity-50"
        (click)="removed.emit()"
      >
        Obriši sto
      </button>
    </fieldset>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableInspector {
  readonly table = input.required<DraftTable>();
  readonly problems = input.required<string[]>();
  readonly disabled = input.required<boolean>();
  readonly changed = output<TableChange>();
  readonly removed = output<void>();

  protected readonly minSize = MIN_TABLE_SIZE;
  protected readonly maxSize = MAX_TABLE_SIZE;
  protected readonly capacities = Array.from({ length: MAX_CAPACITY }, (_, i) => i + 1);
  protected readonly rotations = [0, 45, 90];
  protected readonly shapes: { value: TableShape; label: string }[] = [
    { value: 'ROUND', label: 'Okrugli' },
    { value: 'RECTANGLE', label: 'Pravougaoni' },
  ];

  protected choice(active: boolean): string {
    return active
      ? 'border-slate-300 bg-slate-700 text-white'
      : 'border-slate-700 text-slate-300 hover:border-slate-500';
  }

  /** Neispravan unos se vraća na poslednju ispravnu vrednost. */
  protected commit(field: HTMLInputElement, name: 'tableNumber' | 'width' | 'height'): void {
    const value = field.valueAsNumber;
    const inRange = value >= Number(field.min) && value <= Number(field.max);
    if (Number.isInteger(value) && inRange) this.changed.emit({ [name]: value });
    else field.value = String(this.table()[name]);
  }
}
