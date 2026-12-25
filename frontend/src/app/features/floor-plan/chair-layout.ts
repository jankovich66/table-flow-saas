import { TableShape } from '../../core/models/api.models';

export const CHAIR_WIDTH = 24;
export const CHAIR_DEPTH = 12;
const CHAIR_GAP = 4;

/** Položaj centra stolice u odnosu na centar stola; ugao je u stepenima. */
export interface Chair {
  x: number;
  y: number;
  angle: number;
}

export function layoutChairs(
  shape: TableShape,
  width: number,
  height: number,
  capacity: number,
): Chair[] {
  return shape === 'ROUND'
    ? aroundCircle(width / 2, capacity)
    : aroundRectangle(width, height, capacity);
}

function aroundCircle(radius: number, capacity: number): Chair[] {
  const distance = radius + CHAIR_GAP + CHAIR_DEPTH / 2;
  return Array.from({ length: capacity }, (_, i) => {
    const angle = (360 / capacity) * i;
    const radians = (angle * Math.PI) / 180;
    return { x: Math.sin(radians) * distance, y: -Math.cos(radians) * distance, angle };
  });
}

function aroundRectangle(width: number, height: number, capacity: number): Chair[] {
  // Računa se kao da je duža strana vodoravna, pa se po potrebi okrene.
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  const squareForFour = capacity === 4 && long / short < 1.2;
  const perEnd = capacity >= 6 || squareForFour ? 1 : 0;
  const onSides = capacity - perEnd * 2;
  const top = Math.ceil(onSides / 2);

  const sideOffset = short / 2 + CHAIR_GAP + CHAIR_DEPTH / 2;
  const endOffset = long / 2 + CHAIR_GAP + CHAIR_DEPTH / 2;
  const chairs: Chair[] = [
    ...alongSide(top, long).map((x) => ({ x, y: -sideOffset, angle: 0 })),
    ...alongSide(onSides - top, long).map((x) => ({ x, y: sideOffset, angle: 180 })),
  ];
  if (perEnd) {
    chairs.push({ x: endOffset, y: 0, angle: 90 }, { x: -endOffset, y: 0, angle: 270 });
  }
  return height > width
    ? chairs.map(({ x, y, angle }) => ({ x: -y, y: x, angle: (angle + 90) % 360 }))
    : chairs;
}

function alongSide(count: number, length: number): number[] {
  return Array.from({ length: count }, (_, i) => (length * (i + 0.5)) / count - length / 2);
}
