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
import { DraftTable, GRID } from './draft';

interface Drag {
  key: string;
  pointerId: number;
  /** Razmak od ugla stola do mesta na kome je uhvaćen. */
  offsetX: number;
  offsetY: number;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-GRID, 0],
  ArrowRight: [GRID, 0],
  ArrowUp: [0, -GRID],
  ArrowDown: [0, GRID],
};

@Component({
  selector: 'app-editor-canvas',
  imports: [TableShapeComponent],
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
        @for (item of items(); track item.key) {
          <g
            role="button"
            tabindex="0"
            class="cursor-grab touch-none outline-none active:cursor-grabbing"
            [attr.data-table]="item.table.tableNumber"
            [attr.aria-pressed]="item.key === selectedKey()"
            [attr.aria-label]="item.label"
            (pointerdown)="grab($event, item.key)"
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
      </svg>
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorCanvas {
  readonly tables = input.required<DraftTable[]>();
  readonly selectedKey = input.required<string | null>();
  readonly problems = input.required<ReadonlyMap<string, string[]>>();
  readonly selected = output<string | null>();
  readonly moved = output<{ key: string; x: number; y: number }>();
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
        table,
        invalid: reasons.length > 0,
        label: [`Sto ${draft.tableNumber}, ${draft.capacity} mesta.`, ...reasons].join(' '),
      };
    }),
  );

  protected grab(event: PointerEvent, key: string): void {
    event.stopPropagation();
    if (event.button !== 0 || this.active) return;
    this.selected.emit(key);
    const table = this.tables().find((t) => t.key === key);
    const point = this.toCanvas(event);
    if (!table || !point) return;
    this.active = {
      key,
      pointerId: event.pointerId,
      offsetX: point.x - table.x,
      offsetY: point.y - table.y,
    };
    // Prevlačenje se nastavlja i kada pokazivač izađe sa platna.
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    if (this.active?.pointerId !== event.pointerId) return;
    const point = this.toCanvas(event);
    if (!point) return;
    const { key, offsetX, offsetY } = this.active;
    this.moved.emit({ key, x: point.x - offsetX, y: point.y - offsetY });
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
