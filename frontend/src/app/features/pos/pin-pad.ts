import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { errorMessage } from '../../core/api/api-error';
import { PosStore } from './pos.store';

const PIN_LENGTH = 4;

/** Velika tastatura za prelazak na drugog radnika; radi i fizičkim tasterima. */
@Component({
  selector: 'app-pin-pad',
  template: `
    <dialog
      #dialog
      aria-labelledby="pin-title"
      class="m-auto w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 backdrop:bg-black/70"
      (close)="store.stopSwitching()"
      (cancel)="checking() && $event.preventDefault()"
    >
      <h2 id="pin-title" class="text-center text-2xl font-bold text-white">Unesi svoj PIN</h2>
      <p class="mt-1 text-center text-slate-400">Trenutno radi {{ store.operator() }}</p>
      <div
        role="img"
        class="mt-5 flex justify-center gap-4"
        [attr.aria-label]="'Uneto cifara: ' + pin().length + ' od 4'"
      >
        @for (slot of slots; track slot) {
          <span
            class="size-5 rounded-full border-2 transition-colors"
            [class]="slot < pin().length ? 'border-emerald-400 bg-emerald-400' : 'border-slate-600'"
          ></span>
        }
      </div>
      <p role="alert" class="mt-3 min-h-6 text-center text-rose-300">{{ error() }}</p>
      <div class="mt-2 grid grid-cols-3 gap-2">
        @for (digit of digits; track digit) {
          <button
            type="button"
            class="h-16 touch-manipulation rounded-xl bg-slate-800 text-2xl font-bold text-white transition-colors hover:bg-slate-700 active:bg-slate-600"
            [class.col-start-2]="digit === '0'"
            [class.opacity-50]="checking()"
            [attr.aria-disabled]="checking()"
            (click)="press(digit)"
          >
            {{ digit }}
          </button>
        }
        <button
          type="button"
          class="h-16 touch-manipulation rounded-xl font-semibold text-slate-300 hover:text-white disabled:opacity-50"
          [disabled]="checking() || pin().length === 0"
          (click)="erase()"
        >
          Obriši
        </button>
      </div>
      <button
        type="button"
        class="btn-secondary mt-4 h-12 w-full"
        [disabled]="checking()"
        (click)="dialog.close()"
      >
        Nazad
      </button>
    </dialog>
  `,
  // Na dokumentu, da tasteri rade i kada fokus nije na dugmetu.
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinPad {
  protected readonly store = inject(PosStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly slots = [0, 1, 2, 3];
  protected readonly digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  protected readonly pin = signal('');
  protected readonly error = signal('');
  protected readonly checking = signal(false);

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
    effect(() => {
      const pin = this.pin();
      if (pin.length === PIN_LENGTH && !this.store.busy()) untracked(() => this.submit(pin));
    });
  }

  protected press(digit: string): void {
    if (this.checking() || this.pin().length === PIN_LENGTH) return;
    this.error.set('');
    this.pin.update((pin) => pin + digit);
  }

  protected erase(): void {
    if (!this.checking()) this.pin.update((pin) => pin.slice(0, -1));
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (/^\d$/.test(event.key)) this.press(event.key);
    else if (event.key === 'Backspace') this.erase();
    else return;
    event.preventDefault();
  }

  private submit(pin: string): void {
    if (this.checking()) return;
    this.checking.set(true);
    this.store.switchOperator(pin).subscribe({
      error: (error: unknown) => {
        this.checking.set(false);
        this.pin.set('');
        this.error.set(errorMessage(error));
      },
    });
  }
}
