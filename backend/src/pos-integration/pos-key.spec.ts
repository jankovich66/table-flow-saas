import { hashPosKey, newPosKey, posKeyFrom } from './pos-key';

describe('ključ spoljne kase', () => {
  it('svaki put je drugačiji i prepoznaje se u zaglavlju', () => {
    const key = newPosKey();
    expect(newPosKey()).not.toBe(key);
    expect(posKeyFrom(`Bearer ${key}`)).toBe(key);
    expect(hashPosKey(key)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    undefined,
    '',
    'Bearer',
    'Basic tfk_x',
    'Bearer tfk_kratak',
    `Bearer eyJ.${'a'.repeat(60)}`,
  ])('odbija %p', (header) => {
    expect(posKeyFrom(header)).toBeNull();
  });
});
