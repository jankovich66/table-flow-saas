import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DraftFixture, FIXTURE_NAME, FixtureChange } from './draft';
import { CANVAS, MIN_FIXTURE_SIZE } from './layout-geometry';

@Component({
  selector: 'app-fixture-inspector',
  template: `
    @let f = fixture();
    <h2 class="text-xl font-bold text-white">{{ heading() }}</h2>

    @if (problems().length > 0) {
      <ul role="alert" class="mt-4 space-y-1 rounded-lg bg-rose-950 px-4 py-3 text-rose-100">
        @for (problem of problems(); track problem) {
          <li>{{ problem }}</li>
        }
      </ul>
    }

    <fieldset class="mt-5 space-y-5" [disabled]="disabled()">
      <div>
        <label for="fixture-label" class="field-label">Natpis (nije obavezan)</label>
        <input
          #label
          id="fixture-label"
          class="field"
          maxlength="30"
          [value]="f.label"
          (input)="changed.emit({ label: label.value })"
        />
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label for="fixture-width" class="field-label">Dužina</label>
          <input
            #width
            id="fixture-width"
            type="number"
            class="field"
            step="10"
            [min]="minSize"
            [max]="maxSize"
            [value]="f.width"
            (change)="commit(width, 'width')"
          />
        </div>
        <div>
          <label for="fixture-height" class="field-label">Debljina</label>
          <input
            #height
            id="fixture-height"
            type="number"
            class="field"
            step="10"
            [min]="minSize"
            [max]="maxSize"
            [value]="f.height"
            (change)="commit(height, 'height')"
          />
        </div>
      </div>
      <div role="group" aria-labelledby="fixture-rotation">
        <span id="fixture-rotation" class="field-label">Rotacija</span>
        <div class="grid grid-cols-3 gap-2">
          @for (angle of [0, 45, 90]; track angle) {
            <button
              type="button"
              class="h-11 rounded-lg border font-semibold tabular-nums transition-colors"
              [class]="
                angle === f.rotation
                  ? 'border-slate-300 bg-slate-700 text-white'
                  : 'border-slate-700 text-slate-300 hover:border-slate-500'
              "
              [attr.aria-pressed]="angle === f.rotation"
              (click)="changed.emit({ rotation: angle })"
            >
              {{ angle }}°
            </button>
          }
        </div>
      </div>
      <button
        type="button"
        class="h-11 w-full rounded-lg border border-rose-500/50 font-semibold text-rose-200 transition-colors hover:bg-rose-950 disabled:opacity-50"
        (click)="removed.emit()"
      >
        Obriši element
      </button>
    </fieldset>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FixtureInspector {
  readonly fixture = input.required<DraftFixture>();
  readonly problems = input.required<string[]>();
  readonly disabled = input.required<boolean>();
  readonly changed = output<FixtureChange>();
  readonly removed = output<void>();

  protected readonly minSize = MIN_FIXTURE_SIZE;
  protected readonly maxSize = CANVAS.width;
  protected readonly heading = computed(() => FIXTURE_NAME[this.fixture().type]);

  /** Neispravan unos se vraća na poslednju ispravnu vrednost. */
  protected commit(field: HTMLInputElement, name: 'width' | 'height'): void {
    const value = field.valueAsNumber;
    if (Number.isInteger(value) && value >= this.minSize && value <= this.maxSize) {
      this.changed.emit({ [name]: value });
    } else {
      field.value = String(this.fixture()[name]);
    }
  }
}
