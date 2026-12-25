import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

/** Panel sa desne strane na velikom ekranu, odozdo na telefonu i tabletu. */
@Component({
  selector: 'app-drawer',
  template: `
    <aside
      #panel
      role="dialog"
      aria-labelledby="drawer-title"
      tabindex="-1"
      (keydown.escape)="close()"
      class="animate-drawer-up lg:animate-drawer-in fixed inset-x-0 bottom-0 z-20 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-slate-900 p-6 shadow-2xl shadow-black/60 outline-none lg:inset-y-0 lg:right-0 lg:left-auto lg:max-h-none lg:w-96 lg:rounded-none lg:border-t-0 lg:border-l"
    >
      <header class="flex items-start justify-between gap-4">
        <div>
          <h2 id="drawer-title" class="text-2xl font-bold text-white">{{ heading() }}</h2>
          <p class="mt-1 text-slate-300">{{ subheading() }}</p>
        </div>
        <button
          type="button"
          aria-label="Zatvori"
          class="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          [disabled]="busy()"
          (click)="close()"
        >
          <svg viewBox="0 0 20 20" class="size-5 stroke-current stroke-2" aria-hidden="true">
            <path d="M4 4l12 12M16 4L4 16" stroke-linecap="round" />
          </svg>
        </button>
      </header>
      <ng-content />
    </aside>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Drawer {
  readonly heading = input.required<string>();
  readonly subheading = input.required<string>();
  readonly busy = input(false);
  readonly closed = output<void>();

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  constructor() {
    afterNextRender(() => this.panel().nativeElement.focus());
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }
}
