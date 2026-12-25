import {
  fitsChairs,
  isInsideCanvas,
  minimumSize,
  tableHitsFixture,
  TableGeometry,
  tablesOverlap,
} from './layout-geometry';

const rect = (
  x: number,
  y: number,
  width = 100,
  height = 80,
  rotation = 0,
): TableGeometry => ({ shape: 'RECTANGLE', x, y, width, height, rotation });
const round = (x: number, y: number, size = 90): TableGeometry => ({
  shape: 'ROUND',
  x,
  y,
  width: size,
  height: size,
  rotation: 0,
});

describe('layout-geometry', () => {
  it('računa i prostor za stolice: 40px razmaka je granica', () => {
    expect(tablesOverlap(rect(100, 100), rect(240, 100))).toBe(false);
    expect(tablesOverlap(rect(100, 100), rect(239, 100))).toBe(true);
    expect(tablesOverlap(round(100, 100), round(230, 100))).toBe(false);
    expect(tablesOverlap(round(100, 100), round(228, 100))).toBe(true);
  });

  it('okrugli stolovi dijagonalno mogu bliže nego što bi mogli kvadrati', () => {
    expect(tablesOverlap(round(100, 100), round(195, 195))).toBe(false);
    expect(tablesOverlap(rect(100, 100, 90, 90), rect(195, 195, 90, 90))).toBe(
      true,
    );
  });

  it('uzima u obzir rotaciju', () => {
    const wall = rect(300, 100, 60, 200);
    expect(tablesOverlap(rect(100, 160, 150, 60), wall)).toBe(false);
    expect(tablesOverlap(rect(190, 160, 60, 60), wall)).toBe(false);
    expect(tablesOverlap(rect(190, 160, 60, 60, 45), wall)).toBe(true);
  });

  it('prepoznaje sto unutar drugog stola', () => {
    expect(tablesOverlap(rect(100, 100, 300, 200), round(220, 170, 50))).toBe(
      true,
    );
  });

  it('proverava granice platna sa stolicama i rotacijom', () => {
    expect(isInsideCanvas(rect(20, 20))).toBe(true);
    expect(isInsideCanvas(rect(19, 20))).toBe(false);
    expect(isInsideCanvas(rect(680, 400))).toBe(true);
    expect(isInsideCanvas(rect(681, 400))).toBe(false);
    expect(isInsideCanvas(rect(20, 100, 200, 60, 90))).toBe(true);
    expect(isInsideCanvas(rect(300, 30, 200, 60, 90))).toBe(false);
  });

  it('sto ne sme na element, ali stolice smeju do njega', () => {
    const wall = { x: 200, y: 0, width: 10, height: 500, rotation: 0 };
    expect(tableHitsFixture(round(110, 100), wall)).toBe(false);
    expect(tableHitsFixture(round(112, 100), wall)).toBe(true);
    expect(tableHitsFixture(rect(130, 100, 60, 60), wall)).toBe(false);
    expect(tableHitsFixture(rect(130, 100, 60, 60, 45), wall)).toBe(true);
  });

  it('traži dovoljno velik sto za broj mesta', () => {
    expect(minimumSize('ROUND', 4)).toEqual({ long: 50, short: 50 });
    expect(minimumSize('ROUND', 12)).toEqual({ long: 90, short: 90 });
    expect(minimumSize('RECTANGLE', 12)).toEqual({ long: 140, short: 50 });
    expect(fitsChairs(rect(0, 0, 80, 150), 6)).toBe(true);
    expect(fitsChairs(rect(0, 0, 80, 60), 12)).toBe(false);
  });
});
