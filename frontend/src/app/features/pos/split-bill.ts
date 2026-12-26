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
import { OrderItem, PaymentMethod } from '../../core/models/api.models';
import { formatWhole } from '../../shared/whole-numbers';
import { discounted, DISCOUNTS, PAYMENT_LABEL } from './pos-view';
import { PosStore } from './pos.store';
import { Receipt } from './receipt';

/** Gosti za istim stolom plaćaju svaki svoj deo. */
@Component({
  selector: 'app-split-bill',
  imports: [Receipt],
  template: `
    <dialog
      #dialog
      aria-labelledby="split-title"
      class="m-auto max-h-[94dvh] w-[min(52rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 backdrop:bg-black/70 sm:p-6"
      (close)="store.closeSplit()"
      (cancel)="store.busy() && $event.preventDefault()"
    >
      @if (store.splitPaid(); as result) {
        <h2 id="split-title" class="text-2xl font-bold text-white">
          Naplaćen deo: sto {{ result.paid.tableNumber }}
        </h2>
        <div class="mt-5 grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div class="max-h-[60dvh] overflow-y-auto rounded-lg bg-white">
            <app-receipt [order]="result.paid" [venue]="store.restaurant?.name ?? ''" />
          </div>
          <div class="flex flex-col gap-3">
            <p role="status" class="text-4xl font-extrabold text-emerald-300 tabular-nums">
              {{ whole(result.paid.totalRsd) }} RSD
            </p>
            <p class="text-slate-300">
              {{ labels[result.paid.paymentMethod!] }}.
              @if (result.remaining; as rest) {
                Na stolu ostaje još
                <strong class="text-white">{{ whole(rest.totalRsd) }} RSD</strong>.
              } @else {
                Sve je naplaćeno i sto je slobodan.
              }
            </p>
            <button type="button" class="btn-secondary h-14" (click)="print()">Štampaj</button>
            @if (result.remaining) {
              <button type="button" class="btn-primary h-14" (click)="next()">
                Naplati sledećem gostu
              </button>
            }
            <button
              type="button"
              class="h-14"
              [class]="result.remaining ? 'btn-secondary' : 'btn-primary'"
              (click)="dialog.close()"
            >
              Gotovo
            </button>
          </div>
        </div>
      } @else if (store.order(); as order) {
        <h2 id="split-title" class="text-2xl font-bold text-white">
          Podeli račun: sto {{ order.tableNumber }}
        </h2>
        <p class="mt-1 text-slate-400">Izaberi šta plaća ovaj gost.</p>
        <div class="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_17rem]">
          <ul
            class="divide-y divide-slate-800 md:max-h-[62dvh] md:overflow-y-auto md:pr-2 [scrollbar-width:thin]"
          >
            @for (item of order.items; track item.id) {
              @let count = chosen(item);
              <li
                class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
                [class.text-white]="count > 0"
              >
                <button
                  type="button"
                  class="min-h-11 min-w-32 flex-1 touch-manipulation text-left"
                  [disabled]="count === item.quantity"
                  [attr.aria-label]="'Dodaj jedan: ' + item.itemNameSnapshot"
                  (click)="choose(item, count + 1)"
                >
                  <span class="block font-semibold break-words">{{ item.itemNameSnapshot }}</span>
                  <span class="text-sm text-slate-400 tabular-nums">
                    {{ whole(item.unitPriceRsd) }} RSD{{ item.note ? ', ' + item.note : '' }}
                  </span>
                </button>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="size-11 touch-manipulation rounded-lg bg-slate-800 text-xl font-bold text-white hover:bg-slate-700 disabled:opacity-40"
                    [disabled]="count === 0"
                    [attr.aria-label]="'Manje: ' + item.itemNameSnapshot"
                    (click)="choose(item, count - 1)"
                  >
                    −
                  </button>
                  <span
                    class="min-w-16 text-center text-lg font-bold whitespace-nowrap tabular-nums"
                    [class]="count > 0 ? 'text-emerald-300' : 'text-slate-400'"
                    >{{ count }} / {{ item.quantity }}</span
                  >
                  <button
                    type="button"
                    class="size-11 touch-manipulation rounded-lg bg-slate-800 text-xl font-bold text-white hover:bg-slate-700 disabled:opacity-40"
                    [disabled]="count === item.quantity"
                    [attr.aria-label]="'Više: ' + item.itemNameSnapshot"
                    (click)="choose(item, count + 1)"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    class="h-11 touch-manipulation rounded-lg px-3 font-semibold text-slate-300 hover:text-white disabled:opacity-40"
                    [disabled]="count === item.quantity"
                    [attr.aria-label]="'Sve: ' + item.itemNameSnapshot"
                    (click)="choose(item, item.quantity)"
                  >
                    Sve
                  </button>
                </div>
              </li>
            }
          </ul>
          <div class="flex flex-col gap-3">
            <div>
              <p class="text-slate-300">Plaća sada</p>
              <p class="text-4xl font-extrabold text-white tabular-nums">
                {{ whole(total()) }} RSD
              </p>
              <p class="mt-1 text-slate-400 tabular-nums">
                @if (all()) {
                  Ovo je ceo račun, pa se sto oslobađa.
                } @else {
                  Ostaje {{ whole(order.totalRsd - subtotal()) }} RSD
                }
              </p>
            </div>
            <div class="grid grid-cols-5 gap-1" role="group" aria-label="Popust za ovaj deo">
              @for (percent of discounts(); track percent) {
                <button
                  type="button"
                  class="h-11 rounded-lg text-sm font-semibold tabular-nums transition-colors"
                  [class]="
                    discount() === percent
                      ? 'bg-slate-100 text-slate-950'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  "
                  [attr.aria-pressed]="discount() === percent"
                  (click)="discount.set(percent)"
                >
                  {{ percent }}%
                </button>
              }
            </div>
            <fieldset class="grid gap-2">
              <legend class="field-label">Način plaćanja</legend>
              @for (method of methods; track method) {
                <label class="choice min-h-12 py-2 font-semibold">
                  <input
                    type="radio"
                    name="split-payment"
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
              class="btn-primary h-14 text-lg"
              [disabled]="!payment() || picked().length === 0 || store.busy()"
              (click)="pay()"
            >
              Naplati ovaj deo
            </button>
            <button
              type="button"
              class="btn-secondary"
              [disabled]="store.busy()"
              (click)="dialog.close()"
            >
              Nazad
            </button>
          </div>
        </div>
      } @else {
        <h2 id="split-title" class="text-xl font-bold text-white">Račun više nije otvoren</h2>
        <p class="mt-2">Naplatio ga je ili poništio neko drugi.</p>
        <button type="button" class="btn-primary mt-5" (click)="dialog.close()">U redu</button>
      }
    </dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplitBill {
  protected readonly store = inject(PosStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly receipt = viewChild(Receipt);
  private readonly selection = signal<ReadonlyMap<string, number>>(new Map());

  protected readonly methods: PaymentMethod[] = ['CASH', 'CARD', 'OTHER'];
  protected readonly labels = PAYMENT_LABEL;
  protected readonly whole = formatWhole;
  protected readonly payment = signal<PaymentMethod | null>(null);
  /** Popust izabran na računu važi i za deo, dok konobar ne izabere drugi. */
  protected readonly discount = signal(this.store.discount());
  protected readonly discounts = computed(() =>
    [...new Set<number>([...DISCOUNTS, this.store.discount()])].sort((a, b) => a - b),
  );

  protected readonly picked = computed(() =>
    (this.store.order()?.items ?? [])
      .map((item) => ({ item, quantity: this.chosen(item) }))
      .filter(({ quantity }) => quantity > 0),
  );
  protected readonly subtotal = computed(() =>
    this.picked().reduce((sum, { item, quantity }) => sum + item.unitPriceRsd * quantity, 0),
  );
  protected readonly total = computed(() => discounted(this.subtotal(), this.discount()));
  protected readonly all = computed(() => {
    const items = this.store.order()?.items ?? [];
    return items.length > 0 && items.every((item) => this.chosen(item) === item.quantity);
  });

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  /** Drugi konobar je mogao da smanji količinu dok je prozor otvoren. */
  protected chosen({ id, quantity }: OrderItem): number {
    return Math.min(this.selection().get(id) ?? 0, quantity);
  }

  protected choose({ id, quantity }: OrderItem, count: number): void {
    if (this.store.busy()) return;
    this.selection.update((all) => new Map(all).set(id, Math.max(0, Math.min(count, quantity))));
  }

  protected pay(): void {
    const paymentMethod = this.payment();
    if (!paymentMethod || this.picked().length === 0) return;
    this.store.splitPay({
      items: this.picked().map(({ item, quantity }) => ({ orderItemId: item.id, quantity })),
      paymentMethod,
      discountPercent: this.discount(),
    });
  }

  protected next(): void {
    this.selection.set(new Map());
    this.payment.set(null);
    this.store.nextGuest();
  }

  protected print(): void {
    this.receipt()?.print();
  }
}
