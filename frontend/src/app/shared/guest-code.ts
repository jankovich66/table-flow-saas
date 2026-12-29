import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { parseCode } from '../core/reservation-code';

/** Osoblje upisuje kod koji je gost rekao. */
@Component({
  selector: 'app-guest-code',
  template: `
    <form class="flex items-center gap-2" (submit)="search($event, field)">
      <label for="guest-code" class="font-semibold whitespace-nowrap text-slate-300"
        >Kod gosta</label
      >
      <input
        #field
        id="guest-code"
        class="field w-24 text-center text-lg font-bold tracking-widest tabular-nums"
        inputmode="numeric"
        autocomplete="off"
        maxlength="5"
        placeholder="0000"
        [attr.aria-invalid]="invalid()"
        [attr.aria-describedby]="invalid() ? 'guest-code-error' : null"
        (input)="invalid.set(false)"
      />
      <button class="btn-secondary px-4" [disabled]="busy()">Nađi</button>
    </form>
    @if (invalid()) {
      <p id="guest-code-error" role="alert" class="mt-1 text-sm text-rose-300">
        Kod ima četiri cifre.
      </p>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuestCode {
  readonly busy = input(false);
  readonly searched = output<string>();
  protected readonly invalid = signal(false);

  protected search(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    const code = parseCode(field.value);
    this.invalid.set(!code);
    if (!code) return;
    field.value = '';
    this.searched.emit(code);
  }
}
