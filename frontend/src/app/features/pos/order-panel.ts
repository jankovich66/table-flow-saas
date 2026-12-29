import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { Order, OrderItem } from '../../core/models/api.models';
import { formatLongDate, formatTime } from '../../core/time/slot';
import { formatWhole, parseWhole } from '../../shared/whole-numbers';
import { DISCOUNTS, people } from './pos-view';
import { PosStore } from './pos.store';

@Component({
  selector: 'app-order-panel',
  template: `
    @if (store.selectedTable(); as table) {
      <header class="flex items-baseline justify-between gap-3">
        <h2 class="text-2xl font-extrabold text-white">Sto {{ table.tableNumber }}</h2>
        @if (store.order(); as order) {
          <p class="text-sm text-slate-400">od {{ time(order.openedAt) }}, {{ order.openedBy }}</p>
        }
      </header>
      @if (store.arrivedByQr(); as guest) {
        <p class="mt-2 rounded-lg bg-emerald-950 px-3 py-2 text-sm text-emerald-100">
          {{ guest.guestName ?? 'Gost' }}, {{ people(guest.guestCount) }}. Potvrđeno preko QR-a
          @if (guest.checkedInAt) {
            u {{ time(guest.checkedInAt) }}
          }
        </p>
      }
      @if (store.alert(); as next) {
        <section
          role="alert"
          class="mt-3 shrink-0 rounded-xl border border-amber-400/60 bg-amber-950 p-3 text-amber-100"
        >
          <h3 class="text-lg font-extrabold text-amber-300">
            Rezervacija u {{ time(next.startTime) }}!
          </h3>
          <p class="text-sm">{{ next.guestName ?? 'Gost' }}, {{ people(next.guestCount) }}</p>
          <div class="mt-2 grid gap-1.5">
            @if (store.order()?.items?.length) {
              <button
                type="button"
                class="min-h-11 rounded-lg bg-amber-400 px-3 font-bold text-slate-950 hover:bg-amber-300"
                (click)="store.openCheckout()"
              >
                Naplati i oslobodi sto
              </button>
            } @else {
              <button
                type="button"
                class="min-h-11 rounded-lg bg-amber-400 px-3 font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                [disabled]="store.busy()"
                (click)="store.freeTable()"
              >
                Oslobodi sto
              </button>
            }
            @if (store.order()) {
              <button
                type="button"
                class="min-h-11 rounded-lg bg-amber-900 px-1 text-[0.95rem] font-semibold text-amber-50 hover:bg-amber-800"
                (click)="store.startTransfer()"
              >
                Prebaci račun na drugi sto
              </button>
            }
            <button
              type="button"
              class="min-h-11 rounded-lg bg-amber-900 px-1 text-[0.95rem] font-semibold text-amber-50 hover:bg-amber-800"
              (click)="store.startMoving(next)"
            >
              Prebaci rezervaciju na drugi sto
            </button>
          </div>
        </section>
      }
      @if (store.order(); as order) {
        <ul
          class="mt-3 min-h-24 flex-1 divide-y divide-slate-800 overflow-y-auto [scrollbar-width:thin]"
        >
          @for (item of order.items; track item.id) {
            <li class="py-2">
              <div class="flex items-start justify-between gap-3">
                <p class="min-w-0 font-semibold break-words text-white">
                  {{ item.itemNameSnapshot }}
                </p>
                <p class="font-bold whitespace-nowrap text-white tabular-nums">
                  {{ whole(item.quantity * item.unitPriceRsd) }}
                </p>
              </div>
              <div class="mt-1 flex items-center gap-1">
                <button
                  type="button"
                  class="size-11 touch-manipulation rounded-lg bg-slate-800 text-xl font-bold text-white hover:bg-slate-700"
                  [attr.aria-label]="'Smanji: ' + item.itemNameSnapshot"
                  (click)="store.changeQuantity(order, item, -1)"
                >
                  −
                </button>
                <span class="min-w-9 text-center text-lg font-bold text-white tabular-nums">{{
                  item.quantity
                }}</span>
                <button
                  type="button"
                  class="size-11 touch-manipulation rounded-lg bg-slate-800 text-xl font-bold text-white hover:bg-slate-700"
                  [attr.aria-label]="'Povećaj: ' + item.itemNameSnapshot"
                  (click)="store.changeQuantity(order, item, 1)"
                >
                  +
                </button>
                <button
                  type="button"
                  class="ml-auto h-11 rounded-lg px-2 text-sm font-semibold text-slate-300 hover:text-white"
                  [attr.aria-label]="'Napomena: ' + item.itemNameSnapshot"
                  [attr.aria-expanded]="noting() === item.id"
                  (click)="noting.set(noting() === item.id ? null : item.id)"
                >
                  Napomena
                </button>
                <button
                  type="button"
                  class="h-11 rounded-lg px-2 text-sm font-semibold text-rose-200 hover:text-white"
                  [attr.aria-label]="'Obriši: ' + item.itemNameSnapshot"
                  (click)="store.removeItem(order, item)"
                >
                  Obriši
                </button>
              </div>
              @if (noting() === item.id) {
                <form class="mt-2 flex gap-2" (submit)="saveNote($event, order, item, note.value)">
                  <input
                    #note
                    class="field"
                    maxlength="120"
                    autocomplete="off"
                    placeholder="npr. bez leda"
                    [attr.aria-label]="'Tekst napomene: ' + item.itemNameSnapshot"
                    [value]="item.note ?? ''"
                  />
                  <button class="btn-secondary px-3">Sačuvaj</button>
                </form>
              } @else if (item.note) {
                <p class="mt-1 text-sm break-words text-amber-200">{{ item.note }}</p>
              }
            </li>
          } @empty {
            <li class="py-4 text-slate-400">Račun je prazan. Dodirni artikal da ga dodaš.</li>
          }
        </ul>

        <div class="mt-2 shrink-0 border-t border-slate-700 pt-3">
          <div class="grid grid-cols-6 gap-1" role="group" aria-label="Popust">
            @for (percent of discounts; track percent) {
              <button
                type="button"
                class="h-11 rounded-lg text-sm font-semibold tabular-nums transition-colors"
                [class]="
                  store.discount() === percent
                    ? 'bg-slate-100 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                "
                [attr.aria-pressed]="store.discount() === percent"
                (click)="store.setDiscount(percent)"
              >
                {{ percent }}%
              </button>
            }
            <input
              #custom
              class="field min-w-0 px-1 text-center tabular-nums"
              inputmode="numeric"
              autocomplete="off"
              maxlength="3"
              placeholder="%"
              aria-label="Drugi popust u procentima"
              [value]="isCustom() ? store.discount() : ''"
              (keydown.enter)="custom.blur()"
              (change)="setCustomDiscount(custom)"
            />
          </div>
          @if (store.discount() > 0) {
            <p class="mt-2 flex justify-between text-slate-300 tabular-nums">
              <span>Popust {{ store.discount() }}% na {{ whole(order.totalRsd) }}</span>
              <span>−{{ whole(order.totalRsd - store.total()) }}</span>
            </p>
          }
          <p class="mt-2 flex items-baseline justify-between text-white">
            <span class="font-semibold">Ukupno</span>
            <span class="text-3xl font-extrabold tabular-nums">{{ whole(store.total()) }} RSD</span>
          </p>
          <div class="mt-3 flex gap-2">
            @if (!store.alert()) {
              <button
                type="button"
                class="h-14 min-w-0 flex-1 rounded-lg bg-emerald-500 px-2 leading-tight font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                [disabled]="order.items.length === 0"
                (click)="store.openCheckout()"
              >
                Naplati i zatvori sto
              </button>
            }
            <button
              type="button"
              class="btn-secondary h-14 px-3 leading-tight"
              [class.flex-1]="store.alert()"
              [disabled]="pieces() < 2"
              (click)="store.openSplit()"
            >
              Podeli račun
            </button>
          </div>
          @if (cancelling()) {
            <div role="alert" class="mt-2 flex flex-wrap items-center gap-2">
              <span class="flex-1 text-slate-200">Poništiti ceo račun?</span>
              <button
                type="button"
                class="h-11 rounded-lg bg-rose-600 px-4 font-semibold text-white hover:bg-rose-500"
                (click)="store.cancelOrder(order)"
              >
                Da, poništi
              </button>
              <button type="button" class="btn-secondary px-4" (click)="cancelling.set(false)">
                Ne
              </button>
            </div>
          } @else {
            <div class="mt-2 flex gap-2">
              @if (!store.alert()) {
                <button
                  type="button"
                  class="btn-secondary flex-1 px-2"
                  (click)="store.startTransfer()"
                >
                  Prebaci na drugi sto
                </button>
              }
              @if (order.items.length === 0 || store.isAdmin()) {
                <button
                  type="button"
                  class="h-11 rounded-lg px-3 font-semibold text-rose-200 hover:bg-rose-950"
                  (click)="
                    order.items.length === 0 ? store.cancelOrder(order) : cancelling.set(true)
                  "
                >
                  Poništi
                </button>
              }
            </div>
          }
        </div>
      } @else if (store.busy()) {
        <p class="mt-4 text-slate-400" role="status">Otvaranje računa…</p>
      } @else if (table.status === 'HELD') {
        <p class="mt-4 text-slate-300">
          Gost upravo rezerviše ovaj sto. Sačekaj da potvrdi ili da zaključavanje istekne.
        </p>
      } @else if (store.waiting(); as guest) {
        <p class="mt-4 text-slate-300">
          Rezervisano za
          <span class="font-semibold text-white">{{ guest.guestName ?? 'gosta' }}</span>,
          {{ time(guest.startTime) }}–{{ time(guest.endTime) }}, {{ people(guest.guestCount) }}.
        </p>
        @if (store.tooEarlyUntil(); as from) {
          <p class="mt-4 text-amber-200">
            Dolazak može da se upiše od {{ time(from) }}, {{ date(from) }}.
          </p>
        } @else {
          @if (guest.status === 'NO_SHOW') {
            <p class="mt-4 text-amber-200">
              Rok za dolazak je istekao. Ako je sto još slobodan, gost može da sedne.
            </p>
          }
          <button type="button" class="btn-primary mt-4 h-14" (click)="store.seatGuest(guest)">
            Gost je stigao, otvori račun
          </button>
        }
        @if (guest.status === 'CONFIRMED') {
          <button type="button" class="btn-secondary mt-2" (click)="store.startMoving(guest)">
            Prebaci rezervaciju na drugi sto
          </button>
        }
      } @else {
        <p class="mt-4 text-slate-300">Za ovaj sto nema otvorenog računa.</p>
        <button
          type="button"
          class="btn-primary mt-4 h-14"
          (click)="table.status === 'OCCUPIED' ? store.openBill(table) : store.pickTable(table)"
        >
          Otvori račun
        </button>
      }
    } @else {
      <h2 class="text-xl font-bold text-white">Izaberi sto</h2>
      <p class="mt-2 text-slate-400">
        Dodir na slobodan sto odmah otvara račun, a na zauzet prikazuje njegov.
      </p>
    }
  `,
  host: { class: 'flex min-h-0 flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderPanel {
  protected readonly store = inject(PosStore);
  protected readonly discounts = DISCOUNTS;
  protected readonly whole = formatWhole;
  protected readonly time = formatTime;
  protected readonly date = formatLongDate;
  protected readonly people = people;

  /** Jedan komad nema ko da podeli. */
  protected readonly pieces = computed(() =>
    (this.store.order()?.items ?? []).reduce((sum, { quantity }) => sum + quantity, 0),
  );
  private readonly orderId = computed(() => this.store.order()?.id);
  protected readonly noting = linkedSignal<string | undefined, string | null>({
    source: this.orderId,
    computation: () => null,
  });
  protected readonly cancelling = linkedSignal({
    source: this.orderId,
    computation: () => false,
  });
  protected readonly isCustom = computed(
    () => !DISCOUNTS.some((percent) => percent === this.store.discount()),
  );

  protected saveNote(event: Event, order: Order, item: OrderItem, note: string): void {
    event.preventDefault();
    this.noting.set(null);
    this.store.setNote(order, item, note);
  }

  protected setCustomDiscount(input: HTMLInputElement): void {
    const percent = parseWhole(input.value, 100);
    if (percent === null) {
      this.store.error.set('Popust mora biti ceo broj od 0 do 100.');
      input.value = this.isCustom() ? String(this.store.discount()) : '';
      return;
    }
    this.store.error.set(null);
    this.store.setDiscount(percent);
    if (!this.isCustom()) input.value = '';
  }
}
