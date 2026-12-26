import { discounted, subtotalOf } from './pos-math';

describe('Iznos računa', () => {
  it('sabira stavke', () => {
    expect(subtotalOf([])).toBe(0);
    expect(
      subtotalOf([
        { unitPriceRsd: 180, quantity: 2 },
        { unitPriceRsd: 0, quantity: 5 },
        { unitPriceRsd: 1290, quantity: 1 },
      ]),
    ).toBe(1650);
  });

  it('popust zaokružuje na ceo dinar', () => {
    expect(discounted(1650, 0)).toBe(1650);
    expect(discounted(1650, 100)).toBe(0);
    expect(discounted(155, 10)).toBe(140); // 139,5
    expect(discounted(333, 5)).toBe(316); // 316,35
  });
});
