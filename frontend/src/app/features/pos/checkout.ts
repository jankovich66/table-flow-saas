import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { PaymentMethod } from '../../core/models/api.models';
import { formatWhole } from '../../shared/whole-numbers';
import { PAYMENT_LABEL } from './pos-view';
import { PosStore } from './pos.store';
import { Receipt } from './receipt';

/** Pregled predračuna, način plaćanja i štampa. */
@Component({
  selector: 'app-checkout',
  imports: [Receipt],
  template: `
    <dialog
      #dialog
      aria-labelledby="checkout-title"
      class="m-auto max-h-[94dvh] w-[min(46rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 backdrop:bg-black/70 sm:p-6"
      (close)="store.closeCheckout()"
      (cancel)="store.busy() && $event.preventDefault()"
    >
      @if (shown(); as order) {
        <h2 id="checkout-title" class="text-2xl font-bold text-white">
          {{ store.paid() ? 'Naplaćeno' : 'Naplata' }}: sto {{ order.tableNumber }}
        </h2>
        <div class="mt-5 grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div class="max-h-[60dvh] overflow-y-auto rounded-lg bg-white">
            <app-receipt
              [order]="order"
              [venue]="store.restaurant?.name ?? ''"
              [pendingDiscount]="store.discount()"
            />
          </div>
          <div class="flex flex-col gap-3">
            @if (store.paid(); as paid) {
              <p role="status" class="text-4xl font-extrabold text-emerald-300 tabular-nums">
                {{ whole(paid.totalRsd) }} RSD
              </p>
              <p class="text-slate-300">{{ labels[paid.paymentMethod!] }}. Sto je slobodan.</p>
              <button type="button" class="btn-secondary h-14" (click)="print()">Štampaj</button>
              <button type="button" class="btn-primary h-14" (click)="dialog.close()">
                Gotovo
              </button>
            } @else {
              <p class="text-4xl font-extrabold text-white tabular-nums">
                {{ whole(store.total()) }} RSD
              </p>
              <fieldset class="mt-2 grid gap-2">
                <legend class="field-label">Način plaćanja</legend>
                @for (method of methods; track method) {
                  <label class="choice min-h-14 text-lg font-semibold">
                    <input
                      type="radio"
                      name="payment"
                      class="size-5 accent-emerald-500"
                      [checked]="payment() === method"
                      (change)="payment.set(method)"
                    />
                    {{ labels[method] }}
                  </label>
                }
              </fieldset>
              @if (store.error(); as message) {
                <p role="alert" class="text-rose-300">{{ message }}</p>
              }
              <button
                type="button"
                class="btn-primary mt-1 h-14 text-lg"
                [disabled]="!payment() || store.busy()"
                (click)="store.pay(payment()!)"
              >
                Potvrdi naplatu
              </button>
              <div class="flex gap-3">
                <button type="button" class="btn-secondary flex-1 px-3" (click)="print()">
                  Štampaj predračun
                </button>
                <button
                  type="button"
                  class="btn-secondary px-4"
                  [disabled]="store.busy()"
                  (click)="dialog.close()"
                >
                  Nazad
                </button>
              </div>
            }
          </div>
        </div>
      } @else {
        <h2 id="checkout-title" class="text-xl font-bold text-white">Račun više nije otvoren</h2>
        <p class="mt-2">Naplatio ga je ili poništio neko drugi.</p>
        <button type="button" class="btn-primary mt-5" (click)="dialog.close()">U redu</button>
      }
    </dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Checkout {
  protected readonly store = inject(PosStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly receipt = viewChild(Receipt);

  protected readonly methods: PaymentMethod[] = ['CASH', 'CARD', 'OTHER'];
  protected readonly labels = PAYMENT_LABEL;
  protected readonly whole = formatWhole;
  protected readonly payment = signal<PaymentMethod | null>(null);
  protected readonly shown = computed(() => this.store.paid() ?? this.store.order());

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  protected print(): void {
    this.receipt()?.print();
  }
}
