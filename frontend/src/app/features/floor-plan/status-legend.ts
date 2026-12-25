import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-status-legend',
  template: `
    <ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300" aria-label="Legenda">
      @for (item of items(); track item.label) {
        <li class="flex items-center gap-2">
          <span class="size-3 rounded-full" [class]="item.color"></span>{{ item.label }}
        </li>
      }
    </ul>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusLegend {
  /** Bez rezervacija nema ni zaključanih stolova. */
  readonly liveOnly = input(false);

  protected readonly items = computed(() =>
    this.liveOnly()
      ? [
          { label: 'Slobodan', color: 'bg-emerald-400' },
          { label: 'Zauzet', color: 'bg-rose-400' },
        ]
      : [
          { label: 'Slobodan', color: 'bg-emerald-400' },
          { label: 'Privremeno zaključan', color: 'bg-amber-400' },
          { label: 'Rezervisan ili zauzet', color: 'bg-rose-400' },
        ],
  );
}
