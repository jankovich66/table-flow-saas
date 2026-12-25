import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SlotSelection, toSelection } from '../../core/time/slot';

@Component({
  selector: 'app-slot-toolbar',
  template: `
    <div class="grid grid-cols-2 gap-4 sm:grid-cols-[11rem_9rem_9rem]">
      <div class="col-span-2 sm:col-span-1">
        <label for="slot-date" class="field-label">Datum</label>
        <input
          #date
          id="slot-date"
          type="date"
          class="field"
          [min]="today()"
          [value]="slot().date"
          [disabled]="disabled()"
          (change)="changeDate(date)"
        />
      </div>
      <div>
        <label for="slot-time" class="field-label">Vreme</label>
        <input
          #time
          id="slot-time"
          type="time"
          class="field"
          [value]="slot().time"
          [disabled]="disabled()"
          (change)="changeTime(time)"
        />
      </div>
      <div>
        <label for="party-size" class="field-label">Broj osoba</label>
        <select
          #party
          id="party-size"
          class="field"
          [disabled]="disabled()"
          (change)="partySizeChange.emit(+party.value)"
        >
          @for (size of sizes(); track size) {
            <option [value]="size" [selected]="size === partySize()">{{ size }}</option>
          }
        </select>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotToolbar {
  readonly slot = input.required<SlotSelection>();
  readonly partySize = input.required<number>();
  readonly maxPartySize = input.required<number>();
  readonly disabled = input.required<boolean>();
  readonly slotChange = output<Partial<SlotSelection>>();
  readonly partySizeChange = output<number>();

  protected readonly sizes = computed(() =>
    Array.from({ length: this.maxPartySize() }, (_, i) => i + 1),
  );
  protected readonly today = computed(() => {
    this.slot(); // Ponovo se računa pri svakoj promeni termina.
    return toSelection(new Date()).date;
  });

  protected changeDate(field: HTMLInputElement): void {
    if (field.value && field.validity.valid) this.slotChange.emit({ date: field.value });
    else field.value = this.slot().date;
  }

  protected changeTime(field: HTMLInputElement): void {
    if (field.value) this.slotChange.emit({ time: field.value });
    else field.value = this.slot().time;
  }
}
