import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-status-legend',
  template: `
    <ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300" aria-label="Legenda">
      @for (item of items; track item.label) {
        <li class="flex items-center gap-2">
          <span class="size-3 rounded-full" [class]="item.color"></span>{{ item.label }}
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusLegend {
  protected readonly items = [
    { label: 'Slobodan', color: 'bg-emerald-400' },
    { label: 'Privremeno zaključan', color: 'bg-amber-400' },
    { label: 'Rezervisan ili zauzet', color: 'bg-rose-400' },
  ];
}
