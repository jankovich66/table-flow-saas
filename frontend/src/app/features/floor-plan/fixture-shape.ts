import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FixtureType, LayoutFixture } from '../../core/models/api.models';

const SURFACE: Record<FixtureType, string> = {
  BAR: 'fill-slate-800 stroke-slate-600',
  ENTRANCE: 'fill-slate-900 stroke-slate-500',
  WALL: 'fill-slate-700 stroke-slate-700',
  RESTROOM: 'fill-slate-900 stroke-slate-700',
};
const NAME: Record<FixtureType, string> = {
  BAR: 'Šank',
  ENTRANCE: 'Ulaz',
  WALL: 'Zid',
  RESTROOM: 'Toalet',
};
/** Ispod ove debljine natpis ne staje. */
const MIN_LABEL_SPACE = 18;

/** Šank, ulaz, zid ili toalet; prigušen, da stolovi ostanu u prvom planu. */
@Component({
  selector: 'g[app-fixture-shape]',
  template: `
    @let f = fixture();
    <svg:g [attr.transform]="'rotate(' + f.rotation + ')'">
      <svg:rect
        [attr.x]="-f.width / 2"
        [attr.y]="-f.height / 2"
        [attr.width]="f.width"
        [attr.height]="f.height"
        [attr.rx]="f.type === 'WALL' ? 2 : 6"
        [attr.stroke-width]="selected() || invalid() ? 4 : 1.5"
        [attr.stroke-dasharray]="f.type === 'ENTRANCE' ? '7 5' : null"
        [class]="surface()"
      />
      @if (f.type === 'BAR' && f.width > 24 && f.height > 24) {
        <!-- Unutrašnja ivica pulta -->
        <svg:rect
          [attr.x]="-f.width / 2 + 7"
          [attr.y]="-f.height / 2 + 7"
          [attr.width]="f.width - 14"
          [attr.height]="f.height - 14"
          rx="3"
          class="fill-none stroke-slate-700"
        />
      }
      @if (showLabel()) {
        <svg:text
          text-anchor="middle"
          dominant-baseline="central"
          [attr.transform]="upright() ? 'rotate(-90)' : null"
          class="fill-slate-400 text-[13px] font-semibold"
        >
          {{ f.label }}
        </svg:text>
      }
    </svg:g>
  `,
  host: {
    '[attr.transform]': 'position()',
    role: 'img',
    '[attr.aria-label]': 'name()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FixtureShape {
  readonly fixture = input.required<Omit<LayoutFixture, 'id'>>();
  readonly selected = input(false);
  readonly invalid = input(false);

  protected readonly position = computed(() => {
    const { x, y, width, height } = this.fixture();
    return `translate(${x + width / 2} ${y + height / 2})`;
  });
  protected readonly surface = computed(() => {
    if (this.invalid()) return 'fill-rose-950 stroke-rose-500';
    return this.selected() ? 'fill-slate-700 stroke-slate-100' : SURFACE[this.fixture().type];
  });
  /** Natpis ide duž duže strane. */
  protected readonly upright = computed(() => this.fixture().height > this.fixture().width);
  protected readonly showLabel = computed(() => {
    const { label, width, height } = this.fixture();
    return label !== '' && Math.min(width, height) >= MIN_LABEL_SPACE;
  });
  protected readonly name = computed(() => {
    const { type, label } = this.fixture();
    return label || NAME[type];
  });
}
