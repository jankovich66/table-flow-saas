import { FixtureType, LayoutFixture, LayoutTable } from '../../core/models/api.models';
import {
  Bounds,
  bounds,
  Box,
  CANVAS,
  fitsChairs,
  fixtureBounds,
  isFixtureInsideCanvas,
  isInsideCanvas,
  MIN_FIXTURE_SIZE,
  minimumSize,
  tableHitsFixture,
  tablesOverlap,
} from './layout-geometry';

export const GRID = 10;

/** Sto u nacrtu; nov sto još nema `id`, zato svaki ima svoj `key`. */
export interface DraftTable extends Omit<LayoutTable, 'id'> {
  key: string;
  id?: string;
}

/** Element sale u nacrtu; ključ je jedinstven i u odnosu na stolove. */
export interface DraftFixture extends Omit<LayoutFixture, 'id'> {
  key: string;
  id?: string;
}

export const FIXTURE_NAME: Record<FixtureType, string> = {
  BAR: 'Šank',
  ENTRANCE: 'Ulaz',
  WALL: 'Zid',
  RESTROOM: 'Toalet',
};
const FIXTURE_START: Record<FixtureType, Pick<DraftFixture, 'label' | 'width' | 'height'>> = {
  BAR: { label: 'Šank', width: 200, height: 40 },
  ENTRANCE: { label: 'Ulaz', width: 100, height: 20 },
  WALL: { label: '', width: 200, height: 10 },
  RESTROOM: { label: 'Toalet', width: 100, height: 50 },
};

export function toDraft<T extends { id: string }>(items: T[]): (T & { key: string })[] {
  return items.map((item) => ({ ...item, key: item.id }));
}

export function snap(value: number): number {
  return Math.round(value / GRID) * GRID;
}

/** Hvata poziciju na mrežu i zadržava ceo sto na platnu. */
export function moveTo(table: DraftTable, x: number, y: number): DraftTable {
  return moveInside(table, x, y, bounds);
}

export function moveFixtureTo(fixture: DraftFixture, x: number, y: number): DraftFixture {
  return moveInside(fixture, x, y, fixtureBounds);
}

function moveInside<T extends Box>(
  item: T,
  x: number,
  y: number,
  boundsOf: (item: T) => Bounds,
): T {
  const moved = { ...item, x: snap(x), y: snap(y) };
  const box = boundsOf(moved);
  // Zaokružuje se ka unutrašnjosti, da ostane i na mreži i na platnu.
  const inward = (low: number, high: number) =>
    low < 0 ? Math.ceil(-low / GRID) * GRID : high > 0 ? -Math.ceil(high / GRID) * GRID : 0;
  return {
    ...moved,
    x: moved.x + inward(round(box.left), round(box.right - CANVAS.width)),
    y: moved.y + inward(round(box.top), round(box.bottom - CANVAS.height)),
  };
}

/** Ivice koje se prevlače, u sopstvenim osama elementa pre rotacije. */
export type ResizeEdge = 'right' | 'bottom' | 'corner';

/** Vuče ivicu do tačke na platnu; suprotna ivica ostaje na svom mestu. */
export function resizeTo(
  fixture: DraftFixture,
  point: { x: number; y: number },
  edge: ResizeEdge,
): DraftFixture {
  const angle = (fixture.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const centerX = fixture.x + fixture.width / 2;
  const centerY = fixture.y + fixture.height / 2;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const size = (value: number) => Math.min(CANVAS.width, Math.max(MIN_FIXTURE_SIZE, snap(value)));
  const width = edge === 'bottom' ? fixture.width : size(dx * cos + dy * sin + fixture.width / 2);
  const height = edge === 'right' ? fixture.height : size(dy * cos - dx * sin + fixture.height / 2);

  const shiftX = (width - fixture.width) / 2;
  const shiftY = (height - fixture.height) / 2;
  return {
    ...fixture,
    width,
    height,
    x: round(centerX + shiftX * cos - shiftY * sin - width / 2),
    y: round(centerY + shiftX * sin + shiftY * cos - height / 2),
  };
}

export type FixtureChange = Partial<Pick<DraftFixture, 'label' | 'width' | 'height' | 'rotation'>>;

/** Rotiran ili povećan element uz ivicu se vraća na platno. */
export function applyFixtureChange(fixture: DraftFixture, change: FixtureChange): DraftFixture {
  const next = { ...fixture, ...change };
  return change.label === undefined ? moveFixtureTo(next, next.x, next.y) : next;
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

/** Razlozi zbog kojih raspored ne može da se sačuva, po stolu ili elementu. */
export function findProblems(
  tables: DraftTable[],
  fixtures: DraftFixture[],
  numbersElsewhere: ReadonlySet<number>,
): Map<string, string[]> {
  const problems = new Map<string, string[]>();
  const report = ({ key }: { key: string }, reason: string) =>
    problems.set(key, [...(problems.get(key) ?? []), reason]);

  for (const fixture of fixtures) {
    if (!isFixtureInsideCanvas(fixture)) report(fixture, 'Izlazi van plana sale.');
  }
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
    for (const fixture of fixtures.filter((f) => tableHitsFixture(table, f))) {
      report(table, `Stoji na elementu: ${fixture.label || FIXTURE_NAME[fixture.type]}.`);
    }
  }
  return problems;
}

/** Nov sto na prvom slobodnom mestu, ili null ako mesta nema. */
export function placeNewTable(
  tables: DraftTable[],
  fixtures: DraftFixture[],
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
  return firstFree(
    table,
    (candidate) =>
      isInsideCanvas(candidate) &&
      !tables.some((t) => tablesOverlap(t, candidate)) &&
      !fixtures.some((f) => tableHitsFixture(candidate, f)),
  );
}

/** Nov element na prvom slobodnom mestu, ili null ako mesta nema. */
export function placeNewFixture(
  tables: DraftTable[],
  fixtures: DraftFixture[],
  type: FixtureType,
  key: string,
): DraftFixture | null {
  const occupied = fixtures.map(fixtureBounds);
  return firstFree<DraftFixture>(
    { key, type, ...FIXTURE_START[type], x: 0, y: 0, rotation: 0 },
    (candidate) => {
      const box = fixtureBounds(candidate);
      return (
        isFixtureInsideCanvas(candidate) &&
        !tables.some((t) => boxesOverlap(bounds(t), box)) &&
        !occupied.some((other) => boxesOverlap(other, box))
      );
    },
  );
}

function firstFree<T extends Box>(item: T, isFree: (candidate: T) => boolean): T | null {
  for (let y = 0; y <= CANVAS.height; y += GRID) {
    for (let x = 0; x <= CANVAS.width; x += GRID) {
      const candidate = { ...item, x, y };
      if (isFree(candidate)) return candidate;
    }
  }
  return null;
}

function boxesOverlap(a: Bounds, b: Bounds): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Uklanja šum računanja sa decimalama. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
