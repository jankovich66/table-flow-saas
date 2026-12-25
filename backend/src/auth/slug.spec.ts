import { freeSlug, slugify } from './slug';

describe('slug', () => {
  it('prevodi kvačice, đ i ćirilicu', () => {
    expect(slugify('Kafana „Kod Đoke & Čede“')).toBe('kafana-kod-djoke-cede');
    expect(slugify('Код Љубе')).toBe('kod-ljube');
    expect(slugify('!!!')).toBe('restoran');
  });

  it('dodaje prvi slobodan broj', () => {
    expect(freeSlug('kafana', [])).toBe('kafana');
    expect(freeSlug('kafana', ['kafana', 'kafana-2'])).toBe('kafana-3');
    expect(freeSlug('kafana', ['kafana-stara'])).toBe('kafana');
  });
});
