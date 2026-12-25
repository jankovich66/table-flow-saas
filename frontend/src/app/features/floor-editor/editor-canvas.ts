import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TableAvailability } from '../../core/models/api.models';
import { TableShapeComponent } from '../floor-plan/table-shape';
import { FixtureShape } from '../floor-plan/fixture-shape';
import { DraftFixture, DraftTable, FIXTURE_NAME, GRID, ResizeEdge } from './draft';

interface Drag {
  key: string;
  /** Postavljeno kada se vuče ivica, a ne ceo element. */
  edge?: ResizeEdge;
  pointerId: number;
  /** Razmak od ugla do mesta na kome je uhvaćen. */
  offsetX: number;
  offsetY: number;
}

/** Najmanja površina za hvatanje prstom, u jedinicama platna. */
const MIN_GRIP = 30;
const HANDLE_GAP = 12;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-GRID, 0],
  ArrowRight: [GRID, 0],
  ArrowUp: [0, -GRID],
  ArrowDown: [0, GRID],
};

@Component({
  selector: 'app-editor-canvas',
  imports: [FixtureShape, TableShapeComponent],
  template: `
    <div class="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
      <svg
        #canvas
        viewBox="0 0 800 500"
        role="group"
        aria-label="Platno za raspored stolova"
        class="block h-auto w-full min-w-[580px] select-none lg:max-h-[max(26rem,calc(100dvh-20rem))]"
        (pointerdown)="selected.emit(null)"
        (pointermove)="drag($event)"
        (pointerup)="drop($event)"
        (pointercancel)="drop($event)"
      >
        <defs>
          <pattern id="editor-grid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M10 0H0V10" class="fill-none stroke-slate-800/60" stroke-width="0.5" />
          </pattern>
          <pattern id="editor-grid-major" width="50" height="50" patternUnits="userSpaceOnUse">
            <rect width="50" height="50" fill="url(#editor-grid)" />
            <path d="M50 0H0V50" class="fill-none stroke-slate-800" />
          </pattern>
        </defs>
        <rect width="800" height="500" fill="url(#editor-grid-major)" />
        @for (item of fixtureItems(); track item.fixture.key) {
          <g
            role="button"
            tabindex="0"
            class="cursor-grab touch-none outline-none active:cursor-grabbing"
            [attr.data-fixture]="item.fixture.type"
            [attr.aria-pressed]="item.fixture.key === selectedKey()"
            [attr.aria-label]="item.label"
            (pointerdown)="grab($event, item.fixture)"
            (focus)="selected.emit(item.fixture.key)"
            (keydown)="nudge($event, item.fixture.key)"
          >
            <!-- Tanak zid inače ne bi mogao da se uhvati prstom. -->
            <rect
              [attr.x]="item.hit.x"
              [attr.y]="item.hit.y"
              [attr.width]="item.hit.width"
              [attr.height]="item.hit.height"
              [attr.transform]="item.hit.transform"
              fill="transparent"
            />
            <g
              app-fixture-shape
              aria-hidden="true"
              [fixture]="item.fixture"
              [selected]="item.fixture.key === selectedKey()"
              [invalid]="item.invalid"
            ></g>
          </g>
        }
        @for (item of items(); track item.key) {
          <g
            role="button"
            tabindex="0"
            class="cursor-grab touch-none outline-none active:cursor-grabbing"
            [attr.data-table]="item.table.tableNumber"
            [attr.aria-pressed]="item.key === selectedKey()"
            [attr.aria-label]="item.label"
            (pointerdown)="grab($event, item.draft)"
            (focus)="selected.emit(item.key)"
            (keydown)="nudge($event, item.key)"
          >
            <g
              app-table-shape
              aria-hidden="true"
              [table]="item.table"
              [partySize]="1"
              [interactive]="false"
              [mine]="item.key === selectedKey()"
              [invalid]="item.invalid"
            ></g>
          </g>
        }
        @for (handle of handles(); track handle.edge) {
          <g
            class="cursor-pointer touch-none"
            [attr.data-handle]="handle.edge"
            [attr.transform]="handle.transform"
            (pointerdown)="grabEdge($event, handle.edge)"
          >
            <circle r="16" fill="transparent" />
            <circle r="7" class="fill-slate-100 stroke-slate-950" stroke-width="2" />
          </g>
        }
      </svg>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorCanvas {
  readonly tables = input.required<DraftTable[]>();
  readonly fixtures = input.required<DraftFixture[]>();
  readonly selectedKey = input.required<string | null>();
  readonly problems = input.required<ReadonlyMap<string, string[]>>();
  readonly selected = output<string | null>();
  readonly moved = output<{ key: string; x: number; y: number }>();
  readonly resized = output<{ key: string; x: number; y: number; edge: ResizeEdge }>();
  /** Pomeraj strelicom; položaj zna store, jer pritisci stižu brže od prikaza. */
  readonly nudged = output<{ key: string; dx: number; dy: number }>();

  private readonly canvas = viewChild.required<ElementRef<SVGSVGElement>>('canvas');
  private active: Drag | null = null;

  protected readonly items = computed(() =>
    this.tables().map((draft) => {
      const reasons = this.problems().get(draft.key) ?? [];
      const table: TableAvailability = {
        ...draft,
        id: draft.key,
        zoneId: '',
        status: 'FREE',
        occupiedUntil: null,
        expiresAt: null,
      };
      return {
        key: draft.key,
        draft,
        table,
        invalid: reasons.length > 0,
        label: [`Sto ${draft.tableNumber}, ${draft.capacity} mesta.`, ...reasons].join(' '),
      };
    }),
  );

  protected readonly fixtureItems = computed(() =>
    this.fixtures().map((fixture) => {
      const reasons = this.problems().get(fixture.key) ?? [];
      const { x, y, width, height, rotation } = fixture;
      const padX = Math.max(0, MIN_GRIP - width) / 2;
      const padY = Math.max(0, MIN_GRIP - height) / 2;
      return {
        fixture,
        invalid: reasons.length > 0,
        label: [`${fixture.label || FIXTURE_NAME[fixture.type]}.`, ...reasons].join(' '),
        hit: {
          x: x - padX,
          y: y - padY,
          width: width + 2 * padX,
          height: height + 2 * padY,
          transform: `rotate(${rotation} ${x + width / 2} ${y + height / 2})`,
        },
      };
    }),
  );
  private readonly selectedFixture = computed(
    () => this.fixtures().find((f) => f.key === this.selectedKey()) ?? null,
  );
  /** Ručice su nacrtane malo izvan ivice, da ne pokriju tanak element. */
  protected readonly handles = computed(() => {
    const fixture = this.selectedFixture();
    if (!fixture) return [];
    const { x, y, width, height, rotation } = fixture;
    const place = (edge: ResizeEdge, dx: number, dy: number) => ({
      edge,
      transform: `translate(${x + width / 2} ${y + height / 2}) rotate(${rotation}) translate(${dx} ${dy})`,
    });
    const right = width / 2 + HANDLE_GAP;
    const bottom = height / 2 + HANDLE_GAP;
    return [place('right', right, 0), place('bottom', 0, bottom), place('corner', right, bottom)];
  });

  protected grab(event: PointerEvent, item: DraftTable | DraftFixture): void {
    this.start(event, item.key, item);
  }

  protected grabEdge(event: PointerEvent, edge: ResizeEdge): void {
    const fixture = this.selectedFixture();
    if (!fixture) return;
    const angle = (fixture.rotation * Math.PI) / 180;
    const along = edge === 'bottom' ? 0 : fixture.width / 2;
    const across = edge === 'right' ? 0 : fixture.height / 2;
    // Razmak od same ivice, da se veličina ne promeni već na prvi dodir.
    this.start(
      event,
      fixture.key,
      {
        x: fixture.x + fixture.width / 2 + along * Math.cos(angle) - across * Math.sin(angle),
        y: fixture.y + fixture.height / 2 + along * Math.sin(angle) + across * Math.cos(angle),
      },
      edge,
    );
  }

  private start(
    event: PointerEvent,
    key: string,
    origin: { x: number; y: number },
    edge?: ResizeEdge,
  ): void {
    event.stopPropagation();
    if (event.button !== 0 || this.active) return;
    this.selected.emit(key);
    const point = this.toCanvas(event);
    if (!point) return;
    this.active = {
      key,
      edge,
      pointerId: event.pointerId,
      offsetX: point.x - origin.x,
      offsetY: point.y - origin.y,
    };
    // Prevlačenje se nastavlja i kada pokazivač izađe sa platna.
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    if (this.active?.pointerId !== event.pointerId) return;
    const point = this.toCanvas(event);
    if (!point) return;
    const { key, edge, offsetX, offsetY } = this.active;
    const target = { key, x: point.x - offsetX, y: point.y - offsetY };
    if (edge) this.resized.emit({ ...target, edge });
    else this.moved.emit(target);
  }

  protected drop(event: PointerEvent): void {
    if (this.active?.pointerId === event.pointerId) this.active = null;
  }

  protected nudge(event: KeyboardEvent, key: string): void {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    this.nudged.emit({ key, dx: step[0], dy: step[1] });
  }

  /** Tačka na ekranu u koordinatama platna 800x500. */
  private toCanvas(event: PointerEvent): DOMPoint | null {
    const matrix = this.canvas().nativeElement.getScreenCTM();
    return matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }
}
