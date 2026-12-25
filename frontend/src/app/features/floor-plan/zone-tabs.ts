import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FloorZone } from '../../core/models/api.models';

@Component({
  selector: 'app-zone-tabs',
  template: `
    <div
      class="flex gap-1 overflow-x-auto rounded-lg bg-slate-900 p-1"
      role="group"
      aria-label="Zone"
    >
      @for (zone of zones(); track zone.id) {
        <button
          type="button"
          [attr.aria-pressed]="zone.id === activeId()"
          class="h-10 rounded-md px-4 font-semibold whitespace-nowrap transition-colors"
          [class]="
            zone.id === activeId() ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
          "
          (click)="selected.emit(zone.id)"
        >
          {{ zone.name }}
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneTabs {
  readonly zones = input.required<FloorZone[]>();
  readonly activeId = input.required<string | null>();
  readonly selected = output<string>();
}
