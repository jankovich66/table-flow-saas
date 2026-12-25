import { layoutChairs } from './chair-layout';

describe('layoutChairs', () => {
  it('crta tačno onoliko stolica koliki je kapacitet', () => {
    for (let capacity = 1; capacity <= 12; capacity++) {
      expect(layoutChairs('ROUND', 90, 90, capacity).length).toBe(capacity);
      expect(layoutChairs('RECTANGLE', 160, 80, capacity).length).toBe(capacity);
    }
  });

  it('kod okruglog stola sve stolice su van stola i na istom rastojanju', () => {
    const distances = layoutChairs('ROUND', 90, 90, 6).map(({ x, y }) => Math.hypot(x, y));
    distances.forEach((d) => expect(d).toBeCloseTo(55));
  });

  it('kvadratni sto za četvoro ima po jednu stolicu sa svake strane', () => {
    const angles = layoutChairs('RECTANGLE', 90, 90, 4).map((c) => c.angle);
    expect(angles.sort((a, b) => a - b)).toEqual([0, 90, 180, 270]);
  });

  it('kod visokog stola većina stolica je uz duže, bočne strane', () => {
    const chairs = layoutChairs('RECTANGLE', 80, 150, 6);
    expect(chairs.filter((c) => Math.abs(c.x) > 40).length).toBe(4);
    expect(chairs.filter((c) => Math.abs(c.y) > 75).length).toBe(2);
  });
});
