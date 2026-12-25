import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Poruka o grešci sa opcionom akcijom. */
@Component({
  selector: 'app-notice',
  template: `
    <div
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-rose-100"
    >
      <p>{{ message() }}</p>
      <button
        type="button"
        class="rounded font-semibold underline underline-offset-4 hover:text-white"
        (click)="action.emit()"
      >
        {{ actionLabel() }}
      </button>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Notice {
  readonly message = input.required<string>();
  readonly actionLabel = input.required<string>();
  readonly action = output<void>();
}
