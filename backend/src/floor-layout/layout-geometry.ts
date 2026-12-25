/**
 * Pravila rasporeda stolova. Isti fajl postoji u frontendu
 * (features/floor-editor/layout-geometry.ts); menjaju se zajedno.
 */
export const CANVAS = { width: 800, height: 500 };
/** Prostor za stolice oko svakog stola. */
export const CHAIR_SPACE = 20;
export const MIN_TABLE_SIZE = 50;
export const MAX_TABLE_SIZE = 400;
export const MAX_CAPACITY = 20;
/** Zid može da bude tanak koliko i korak mreže. */
export const MIN_FIXTURE_SIZE = 10;

/** Širina stolice sa razmakom do sledeće. */
const CHAIR_PITCH = 28;
/** Krug se računa kao mnogougao opisan oko njega. */
const CIRCLE_SIDES = 32;
/** Stolovi koji se samo dodiruju ne smatraju se preklopljenim. */
const TOLERANCE = 0.01;

/** Pravougaonik na platnu; x/y je gornji levi ugao pre rotacije oko centra. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface TableGeometry extends Box {
  shape: 'ROUND' | 'RECTANGLE';
}

interface Point {
  x: number;
  y: number;
}

/** Da li je ceo sto, zajedno sa stolicama, na platnu. */
export function isInsideCanvas(table: TableGeometry): boolean {
  return fitsCanvas(bounds(table));
}

export function isFixtureInsideCanvas(fixture: Box): boolean {
  return fitsCanvas(fixtureBounds(fixture));
}

function fitsCanvas({ left, right, top, bottom }: Bounds): boolean {
  return (
    left >= -TOLERANCE &&
    top >= -TOLERANCE &&
    right <= CANVAS.width + TOLERANCE &&
    bottom <= CANVAS.height + TOLERANCE
  );
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Pravougaonik koji obuhvata sto i stolice. */
export function bounds(table: TableGeometry): Bounds {
  const rotation = table.shape === 'ROUND' ? 0 : table.rotation;
  return rotatedBounds({ ...table, rotation }, CHAIR_SPACE);
}

export function fixtureBounds(fixture: Box): Bounds {
  return rotatedBounds(fixture, 0);
}

function rotatedBounds(box: Box, margin: number): Bounds {
  const center = centerOf(box);
  const halfWidth = box.width / 2 + margin;
  const halfHeight = box.height / 2 + margin;
  const angle = radians(box.rotation);
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const x = halfWidth * cos + halfHeight * sin;
  const y = halfWidth * sin + halfHeight * cos;
  return {
    left: center.x - x,
    right: center.x + x,
    top: center.y - y,
    bottom: center.y + y,
  };
}

export function tablesOverlap(a: TableGeometry, b: TableGeometry): boolean {
  return outlinesOverlap(outline(a, CHAIR_SPACE), outline(b, CHAIR_SPACE));
}

/** Sto ne sme da stoji na elementu, ali stolice smeju da mu priđu. */
export function tableHitsFixture(table: TableGeometry, fixture: Box): boolean {
  return outlinesOverlap(outline(table, 0), rectangle(fixture, 0));
}

/** Preklapanje stvarnih oblika: traži pravac u kome su razdvojeni. */
function outlinesOverlap(first: Point[], second: Point[]): boolean {
  return [...axes(first), ...axes(second)].every((axis) => {
    const p = project(first, axis);
    const q = project(second, axis);
    return p.max - q.min > TOLERANCE && q.max - p.min > TOLERANCE;
  });
}

/** Najmanje dimenzije na kojima stolice staju jedna pored druge. */
export function minimumSize(
  shape: TableGeometry['shape'],
  capacity: number,
): { long: number; short: number } {
  if (shape === 'ROUND') {
    const diameter = (capacity * CHAIR_PITCH) / Math.PI - CHAIR_SPACE;
    const size = roundUp(Math.max(MIN_TABLE_SIZE, diameter));
    return { long: size, short: size };
  }
  const atEnds = capacity >= 6 ? 2 : 0;
  const perSide = Math.ceil((capacity - atEnds) / 2);
  return {
    long: roundUp(Math.max(MIN_TABLE_SIZE, perSide * CHAIR_PITCH)),
    short: MIN_TABLE_SIZE,
  };
}

export function fitsChairs(table: TableGeometry, capacity: number): boolean {
  const { long, short } = minimumSize(table.shape, capacity);
  return (
    Math.max(table.width, table.height) >= long &&
    Math.min(table.width, table.height) >= short
  );
}

function outline(table: TableGeometry, margin: number): Point[] {
  if (table.shape === 'RECTANGLE') {
    return rectangle(table, margin);
  }
  const center = centerOf(table);
  const radius = (table.width / 2 + margin) / Math.cos(Math.PI / CIRCLE_SIDES);
  return Array.from({ length: CIRCLE_SIDES }, (_, i) => {
    const angle = (2 * Math.PI * (i + 0.5)) / CIRCLE_SIDES;
    return {
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    };
  });
}

function rectangle(box: Box, margin: number): Point[] {
  const center = centerOf(box);
  const halfWidth = box.width / 2 + margin;
  const halfHeight = box.height / 2 + margin;
  const cos = Math.cos(radians(box.rotation));
  const sin = Math.sin(radians(box.rotation));
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ].map(({ x, y }) => ({
    x: center.x + x * cos - y * sin,
    y: center.y + x * sin + y * cos,
  }));
}

/** Normale na stranice mnogougla, jedinične dužine. */
function axes(points: Point[]): Point[] {
  return points.map((point, i) => {
    const next = points[(i + 1) % points.length];
    const x = point.y - next.y;
    const y = next.x - point.x;
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  });
}

function project(points: Point[], axis: Point): { min: number; max: number } {
  const values = points.map((p) => p.x * axis.x + p.y * axis.y);
  return { min: Math.min(...values), max: Math.max(...values) };
}

function centerOf(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundUp(value: number): number {
  return Math.ceil(value / 10) * 10;
}
