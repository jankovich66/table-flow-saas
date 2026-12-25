import { LayoutTable } from '../../core/models/api.models';
import {
  bounds,
  CANVAS,
  fitsChairs,
  isInsideCanvas,
  minimumSize,
  tablesOverlap,
} from './layout-geometry';

export const GRID = 10;

/** Sto u nacrtu; nov sto još nema `id`, zato svaki ima svoj `key`. */
export interface DraftTable extends Omit<LayoutTable, 'id'> {
  key: string;
  id?: string;
}

export function toDraft(tables: LayoutTable[]): DraftTable[] {
  return tables.map((table) => ({ ...table, key: table.id }));
}

export function snap(value: number): number {
  return Math.round(value / GRID) * GRID;
}

/** Hvata poziciju na mrežu i zadržava ceo sto na platnu. */
export function moveTo(table: DraftTable, x: number, y: number): DraftTable {
  const moved = { ...table, x: snap(x), y: snap(y) };
  const box = bounds(moved);
  // Zaokružuje se ka unutrašnjosti, da sto ostane i na mreži i na platnu.
  const inward = (low: number, high: number) =>
    low < 0 ? Math.ceil(-low / GRID) * GRID : high > 0 ? -Math.ceil(high / GRID) * GRID : 0;
  return {
    ...moved,
    x: moved.x + inward(round(box.left), round(box.right - CANVAS.width)),
    y: moved.y + inward(round(box.top), round(box.bottom - CANVAS.height)),
  };
}

export type TableChange = Partial<
  Pick<DraftTable, 'tableNumber' | 'capacity' | 'shape' | 'width' | 'height' | 'rotation'>
>;

/** Primenjuje izmenu i usklađuje oblik i veličinu sa njom. */
export function applyChange(table: DraftTable, change: TableChange): DraftTable {
  const next = { ...table, ...change };
  if (next.shape === 'ROUND') {
    const size = change.width ?? change.height ?? Math.min(next.width, next.height);
    next.width = next.height = size;
    next.rotation = 0;
  }
  // Ručno unete dimenzije se ne diraju; za njih se prikazuje upozorenje.
  const resized = change.width !== undefined || change.height !== undefined;
  if (!resized && !fitsChairs(next, next.capacity)) {
    const { long, short } = minimumSize(next.shape, next.capacity);
    const wide = next.width >= next.height;
    next.width = Math.max(next.width, wide ? long : short);
    next.height = Math.max(next.height, wide ? short : long);
  }
  return next;
}

/** Razlozi zbog kojih raspored ne može da se sačuva, po stolu. */
export function findProblems(
  tables: DraftTable[],
  numbersElsewhere: ReadonlySet<number>,
): Map<string, string[]> {
  const problems = new Map<string, string[]>();
  const report = (table: DraftTable, reason: string) =>
    problems.set(table.key, [...(problems.get(table.key) ?? []), reason]);

  for (const table of tables) {
    if (!isInsideCanvas(table)) report(table, 'Izlazi van plana sale.');
    if (!fitsChairs(table, table.capacity)) report(table, 'Premali je za ovaj broj mesta.');
    if (numbersElsewhere.has(table.tableNumber)) report(table, 'Broj stola postoji u drugoj zoni.');
    if (tables.some((t) => t !== table && t.tableNumber === table.tableNumber)) {
      report(table, 'Drugi sto u ovoj zoni ima isti broj.');
    }
    const overlapping = tables.filter((t) => t !== table && tablesOverlap(t, table));
    if (overlapping.length > 0) {
      report(table, `Preklapa se sa: ${overlapping.map((t) => t.tableNumber).join(', ')}.`);
    }
  }
  return problems;
}

/** Nov sto na prvom slobodnom mestu, ili null ako mesta nema. */
export function placeNewTable(
  tables: DraftTable[],
  tableNumber: number,
  key: string,
): DraftTable | null {
  const table: DraftTable = {
    key,
    tableNumber,
    capacity: 4,
    shape: 'ROUND',
    x: 0,
    y: 0,
    width: 90,
    height: 90,
    rotation: 0,
  };
  for (let y = 0; y <= CANVAS.height; y += GRID) {
    for (let x = 0; x <= CANVAS.width; x += GRID) {
      const candidate = { ...table, x, y };
      if (isInsideCanvas(candidate) && !tables.some((t) => tablesOverlap(t, candidate))) {
        return candidate;
      }
    }
  }
  return null;
}

/** Uklanja šum računanja sa decimalama. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
