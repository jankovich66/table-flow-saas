import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { Order } from '../../core/models/api.models';
import { formatWhole } from '../../shared/whole-numbers';
import { discounted, PAYMENT_LABEL } from './pos-view';

const PIXELS_PER_MM = 96 / 25.4;
const STAMP = new Intl.DateTimeFormat('sr-Latn-RS', {
  timeZone: 'Europe/Belgrade',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Interni predračun za termalni štampač od 80 mm. */
@Component({
  selector: 'app-receipt',
  template: `
    @let o = order();
    <p class="center strong venue">{{ venue() }}</p>
    <p class="center strong">INTERNI PREDRAČUN</p>
    <p class="center">Nije fiskalni račun</p>
    <hr />
    <p class="row">
      <span>Sto {{ o.tableNumber }}</span
      ><span>{{ stamp() }}</span>
    </p>
    <p>Radnik: {{ o.closedBy ?? o.openedBy }}</p>
    <hr />
    @for (item of o.items; track item.id) {
      <p class="strong name">{{ item.itemNameSnapshot }}</p>
      <p class="row">
        <span>{{ item.quantity }} x {{ whole(item.unitPriceRsd) }}</span
        ><span>{{ whole(item.quantity * item.unitPriceRsd) }}</span>
      </p>
      @if (item.note) {
        <p class="name">({{ item.note }})</p>
      }
    }
    <hr />
    @if (discount() > 0) {
      <p class="row">
        <span>Zbir</span><span>{{ whole(subtotal()) }}</span>
      </p>
      <p class="row">
        <span>Popust {{ discount() }}%</span><span>-{{ whole(subtotal() - total()) }}</span>
      </p>
    }
    <p class="row strong total">
      <span>UKUPNO</span><span>{{ whole(total()) }} RSD</span>
    </p>
    @if (o.paymentMethod; as method) {
      <p class="row">
        <span>Plaćeno</span><span>{{ labels[method] }}</span>
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
      width: 72mm;
      max-width: 100%;
      padding: 3mm;
      background: white;
      color: black;
      font:
        12px/1.45 ui-monospace,
        Consolas,
        monospace;
    }
    .center {
      text-align: center;
    }
    .strong {
      font-weight: 700;
    }
    .venue {
      font-size: 15px;
    }
    .total {
      font-size: 16px;
    }
    .name {
      overflow-wrap: anywhere;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 3mm;
    }
    hr {
      margin: 2mm 0;
      border: 0;
      border-top: 1px dashed black;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Receipt {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly order = input.required<Order>();
  readonly venue = input.required<string>();
  /** Izabran popust dok račun još nije naplaćen. */
  readonly pendingDiscount = input(0);

  protected readonly labels = PAYMENT_LABEL;
  protected readonly whole = formatWhole;
  protected readonly stamp = computed(() =>
    STAMP.format(this.order().closedAt ? new Date(this.order().closedAt!) : new Date()),
  );
  protected readonly discount = computed(() =>
    this.order().status === 'PAID' ? this.order().discountPercent : this.pendingDiscount(),
  );
  protected readonly subtotal = computed(() =>
    this.order().items.reduce((sum, item) => sum + item.quantity * item.unitPriceRsd, 0),
  );
  protected readonly total = computed(() => discounted(this.subtotal(), this.discount()));

  /**
   * Štampa samo ovaj predračun. Kopija ide direktno u body, a visina papira se
   * meri, jer CSS ne ume da kaže "80 mm široko, visoko koliko treba".
   */
  print(): void {
    const sheet = document.createElement('div');
    sheet.className = 'print-sheet';
    sheet.append(this.host.nativeElement.cloneNode(true));
    document.body.append(sheet);
    const height = Math.ceil(sheet.getBoundingClientRect().height / PIXELS_PER_MM) + 2;
    const page = document.createElement('style');
    page.textContent = `@page { size: 80mm ${Math.max(height, 80)}mm; margin: 0; }`;
    document.head.append(page);
    document.body.classList.add('printing-sheet');
    const cleanUp = () => {
      sheet.remove();
      page.remove();
      document.body.classList.remove('printing-sheet');
    };
    window.addEventListener('afterprint', cleanUp, { once: true });
    window.print();
  }
}
