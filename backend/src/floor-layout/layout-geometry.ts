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

/** Širina stolice sa razmakom do sledeće. */
const CHAIR_PITCH = 28;
/** Krug se računa kao mnogougao opisan oko njega. */
const CIRCLE_SIDES = 32;
/** Stolovi koji se samo dodiruju ne smatraju se preklopljenim. */
const TOLERANCE = 0.01;

export interface TableGeometry {
  shape: 'ROUND' | 'RECTANGLE';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

interface Point {
  x: number;
  y: number;
}

/** Da li je ceo sto, zajedno sa stolicama, na platnu. */
export function isInsideCanvas(table: TableGeometry): boolean {
  const { left, right, top, bottom } = bounds(table);
  return (
    left >= -TOLERANCE &&
    top >= -TOLERANCE &&
    right <= CANVAS.width + TOLERANCE &&
    bottom <= CANVAS.height + TOLERANCE
  );
}

/** Pravougaonik koji obuhvata sto i stolice. */
export function bounds(table: TableGeometry) {
  const center = centerOf(table);
  const halfWidth = table.width / 2 + CHAIR_SPACE;
  const halfHeight = table.height / 2 + CHAIR_SPACE;
  const angle = radians(table.shape === 'ROUND' ? 0 : table.rotation);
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

/** Preklapanje stvarnih oblika: traži pravac u kome su stolovi razdvojeni. */
export function tablesOverlap(a: TableGeometry, b: TableGeometry): boolean {
  const first = outline(a);
  const second = outline(b);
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

function outline(table: TableGeometry): Point[] {
  const center = centerOf(table);
  if (table.shape === 'ROUND') {
    const radius =
      (table.width / 2 + CHAIR_SPACE) / Math.cos(Math.PI / CIRCLE_SIDES);
    return Array.from({ length: CIRCLE_SIDES }, (_, i) => {
      const angle = (2 * Math.PI * (i + 0.5)) / CIRCLE_SIDES;
      return {
        x: center.x + radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      };
    });
  }
  const halfWidth = table.width / 2 + CHAIR_SPACE;
  const halfHeight = table.height / 2 + CHAIR_SPACE;
  const cos = Math.cos(radians(table.rotation));
  const sin = Math.sin(radians(table.rotation));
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

function centerOf(table: TableGeometry): Point {
  return { x: table.x + table.width / 2, y: table.y + table.height / 2 };
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundUp(value: number): number {
  return Math.ceil(value / 10) * 10;
}
