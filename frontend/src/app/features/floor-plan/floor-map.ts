import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FloorFixture, TableAvailability } from '../../core/models/api.models';
import { FixtureShape } from './fixture-shape';
import { TableShapeComponent } from './table-shape';

@Component({
  selector: 'app-floor-map',
  imports: [FixtureShape, TableShapeComponent],
  template: `
    <div class="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
      <!-- Na telefonu mapa zadržava čitljivu veličinu i pomera se u stranu. -->
      <svg
        viewBox="0 0 800 500"
        role="group"
        [attr.aria-label]="'Plan sale: ' + zoneName()"
        class="block h-auto w-full transition-opacity duration-200 select-none"
        [class]="
          compact()
            ? 'max-h-[30dvh] lg:max-h-[38dvh] xl:max-h-none'
            : 'min-w-[580px] lg:max-h-[max(26rem,calc(100dvh-22rem))]'
        "
        [class.opacity-40]="!ready()"
      >
        <defs>
          <pattern id="floor-tiles" width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M50 0H0V50" class="fill-none stroke-slate-800/70" />
          </pattern>
        </defs>
        <rect width="800" height="500" fill="url(#floor-tiles)" />
        @for (fixture of fixtures(); track fixture.id) {
          <g app-fixture-shape [fixture]="fixture"></g>
        }
        @for (table of tables(); track table.id) {
          <g
            app-table-shape
            [table]="table"
            [partySize]="partySize()"
            [mine]="table.id === mineId()"
            [interactive]="ready() && interactive()"
            [staffMode]="staffMode()"
            [approximate]="approximate()"
            [amount]="amounts()?.get(table.id) ?? null"
            [alert]="alerts()?.get(table.id) ?? null"
            (picked)="picked.emit($event)"
          ></g>
        }
      </svg>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FloorMap {
  readonly tables = input.required<TableAvailability[]>();
  readonly fixtures = input.required<FloorFixture[]>();
  readonly zoneName = input.required<string>();
  readonly partySize = input.required<number>();
  readonly mineId = input.required<string | null>();
  readonly ready = input.required<boolean>();
  readonly interactive = input.required<boolean>();
  readonly staffMode = input(false);
  /** Vreme oslobađanja je za goste okvirno. */
  readonly approximate = input(false);
  /** Kasa: cela sala staje u svoj deo ekrana. */
  readonly compact = input(false);
  /** Iznosi otvorenih računa po ID-ju stola. */
  readonly amounts = input<ReadonlyMap<string, number> | null>(null);
  /** Kasa: vreme rezervacije koja uskoro počinje na zauzetom stolu. */
  readonly alerts = input<ReadonlyMap<string, string> | null>(null);
  readonly picked = output<TableAvailability>();
}
