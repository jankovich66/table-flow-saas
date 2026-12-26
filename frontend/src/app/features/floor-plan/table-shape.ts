import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TableAvailability, TableStatus } from '../../core/models/api.models';
import { ClockService } from '../../core/time/clock.service';
import { formatWhole } from '../../shared/whole-numbers';
import { formatCountdown, formatTime } from '../../core/time/slot';
import { CHAIR_DEPTH, CHAIR_WIDTH, layoutChairs } from './chair-layout';

const SURFACE: Record<TableStatus, string> = {
  FREE: 'fill-emerald-950 stroke-emerald-400',
  HELD: 'fill-amber-950 stroke-amber-400',
  RESERVED: 'fill-rose-950 stroke-rose-400',
  OCCUPIED: 'fill-rose-950 stroke-rose-400',
};
const CHAIR: Record<TableStatus, string> = {
  FREE: 'fill-emerald-600',
  HELD: 'fill-amber-600',
  RESERVED: 'fill-rose-700',
  OCCUPIED: 'fill-rose-700',
};
const DETAIL: Record<TableStatus, string> = {
  FREE: 'fill-emerald-200',
  HELD: 'fill-amber-200',
  RESERVED: 'fill-rose-200',
  OCCUPIED: 'fill-rose-200',
};

@Component({
  selector: 'g[app-table-shape]',
  template: `
    <svg:g [attr.transform]="'rotate(' + table().rotation + ')'">
      @for (chair of chairs(); track $index) {
        <svg:rect
          [attr.x]="-chairWidth / 2"
          [attr.y]="-chairDepth / 2"
          [attr.width]="chairWidth"
          [attr.height]="chairDepth"
          rx="5"
          [attr.transform]="
            'translate(' + chair.x + ' ' + chair.y + ') rotate(' + chair.angle + ')'
          "
          [class]="'transition-colors duration-300 ' + chairClass()"
        />
      }
      <svg:rect
        [attr.x]="-table().width / 2"
        [attr.y]="-table().height / 2"
        [attr.width]="table().width"
        [attr.height]="table().height"
        [attr.rx]="table().shape === 'ROUND' ? table().width / 2 : 12"
        [attr.stroke-width]="mine() || invalid() ? 5 : alert() ? 4 : 2"
        [class]="'surface transition-all duration-300 ' + surfaceClass()"
      />
    </svg:g>
    <svg:text text-anchor="middle" y="-2" class="fill-white text-[22px] font-extrabold">
      {{ table().tableNumber }}
    </svg:text>
    @if (badge(); as amount) {
      <svg:g transform="translate(0 21)">
        <svg:rect
          [attr.x]="-amount.width / 2"
          y="-14"
          [attr.width]="amount.width"
          height="28"
          rx="14"
          class="fill-slate-100"
        />
        <svg:text
          text-anchor="middle"
          y="6.5"
          class="fill-slate-950 text-[19px] font-extrabold tabular-nums"
        >
          {{ amount.text }}
        </svg:text>
      </svg:g>
    } @else {
      <svg:text
        text-anchor="middle"
        y="17"
        [class]="'text-[13px] font-semibold tabular-nums ' + detailClass()"
      >
        {{ detail() }}
      </svg:text>
    }
    @if (alert(); as time) {
      <svg:g [attr.transform]="'translate(0 ' + alertOffset() + ')'">
        <svg:rect x="-59" y="-14" width="118" height="28" rx="14" class="fill-amber-400" />
        <svg:text
          text-anchor="middle"
          y="6"
          class="fill-slate-950 text-[17px] font-extrabold tabular-nums"
        >
          Rez. u {{ time }}!
        </svg:text>
      </svg:g>
    }
  `,
  styles: `
    :host {
      transition: opacity 300ms;
      outline: none;
    }
    :host(.selectable) {
      cursor: pointer;
    }
    :host(.selectable:hover) .surface,
    :host(.selectable:focus-visible) .surface {
      stroke-width: 4;
      filter: brightness(1.5);
    }
    :host(:focus-visible) .surface {
      stroke: white;
    }
  `,
  host: {
    '[attr.transform]': 'position()',
    '[attr.role]': 'selectable() ? "button" : "img"',
    '[attr.tabindex]': 'selectable() ? 0 : null',
    '[attr.aria-label]': 'label()',
    '[class.selectable]': 'selectable()',
    '[style.opacity]': 'tooSmall() ? 0.35 : 1',
    '(click)': 'pick()',
    '(keydown.enter)': 'pick()',
    '(keydown.space)': 'pick(); $event.preventDefault()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableShapeComponent {
  private readonly clock = inject(ClockService);

  readonly table = input.required<TableAvailability>();
  readonly partySize = input.required<number>();
  /** Sto koji je gost upravo zaključao, odnosno koji je osoblje izabralo. */
  readonly mine = input(false);
  readonly interactive = input(true);
  /** Osoblje može da izabere i zauzet sto. */
  readonly staffMode = input(false);
  /** Vreme oslobađanja je procena: "~18:40" umesto "do 18:40". */
  readonly approximate = input(false);
  /** Editor: sto se preklapa ili izlazi sa platna. */
  readonly invalid = input(false);
  /** Iznos otvorenog računa; 0 je račun bez stavki. */
  readonly amount = input<number | null>(null);
  /** Vreme rezervacije koja uskoro počinje, a sto je još zauzet. */
  readonly alert = input<string | null>(null);
  readonly picked = output<TableAvailability>();

  protected readonly chairWidth = CHAIR_WIDTH;
  protected readonly chairDepth = CHAIR_DEPTH;

  protected readonly chairs = computed(() => {
    const { shape, width, height, capacity } = this.table();
    return layoutChairs(shape, width, height, capacity);
  });
  protected readonly position = computed(() => {
    const { x, y, width, height } = this.table();
    return `translate(${x + width / 2} ${y + height / 2})`;
  });
  protected readonly tooSmall = computed(
    () => !this.mine() && this.table().capacity < this.partySize(),
  );
  protected readonly selectable = computed(
    () =>
      this.interactive() &&
      (this.staffMode() || (!this.tooSmall() && this.table().status === 'FREE')),
  );

  protected readonly surfaceClass = computed(() =>
    this.invalid()
      ? 'fill-rose-950 stroke-rose-500'
      : this.alert()
        ? 'fill-rose-950 stroke-amber-400'
        : SURFACE[this.table().status],
  );
  /** Oznaka stoji iznad stola, a uz gornju ivicu sale ispod njega. */
  protected readonly alertOffset = computed(() => {
    const { y, width, height, rotation } = this.table();
    const half = (rotation % 180 === 0 ? height : width) / 2;
    return y + height / 2 - half < 34 ? half + 16 : -half - 16;
  });
  protected readonly chairClass = computed(() => CHAIR[this.table().status]);
  protected readonly detailClass = computed(() => DETAIL[this.table().status]);

  protected readonly detail = computed(() => {
    const { status, capacity, expiresAt, occupiedUntil } = this.table();
    if (status === 'FREE') return `${capacity} os.`;
    if (status === 'HELD') {
      return expiresAt ? formatCountdown(Date.parse(expiresAt) - this.clock.now()) : 'čeka';
    }
    return occupiedUntil
      ? `${this.approximate() ? '~' : 'do '}${formatTime(occupiedUntil)}`
      : 'zauzet';
  });

  protected readonly badge = computed(() => {
    const amount = this.amount();
    if (amount === null) return null;
    const text = `${formatWhole(amount)} RSD`;
    return { text, width: text.length * 11 + 14 };
  });

  /** Bez odbrojavanja, da čitač ekrana ne najavljuje svaku sekundu. */
  protected readonly label = computed(() => {
    const { tableNumber, capacity, status, occupiedUntil } = this.table();
    const until = occupiedUntil
      ? ` ${this.approximate() ? 'oko' : 'do'} ${formatTime(occupiedUntil)}`
      : '';
    const text = {
      FREE: this.tooSmall() ? 'premali za izabrani broj osoba' : 'slobodan',
      HELD: this.mine() && !this.staffMode() ? 'zaključan za tebe' : 'privremeno zaključan',
      RESERVED: 'rezervisan' + (occupiedUntil ? ` do ${formatTime(occupiedUntil)}` : ''),
      OCCUPIED: this.approximate() ? `zauzet, oslobađa se${until}` : `zauzet${until}`,
    }[status];
    const amount = this.amount();
    const alert = this.alert() ? `, rezervacija u ${this.alert()}` : '';
    const bill = amount === null ? '' : `, račun ${formatWhole(amount)} dinara`;
    return `Sto ${tableNumber}, ${capacity} mesta, ${text}${bill}${alert}`;
  });

  protected pick(): void {
    if (this.selectable()) this.picked.emit(this.table());
  }
}
