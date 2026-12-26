import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { MenuApi } from '../../core/api/menu.api';
import { AuthStore } from '../../core/auth/auth.store';
import { MenuCategory, MenuItem } from '../../core/models/api.models';
import { isOffered } from './menu-numbers';
import { formatWhole, parseWhole } from '../../shared/whole-numbers';
import { MenuPage } from './menu.page';
import { MenuStore } from './menu.store';

const item = (id: string, changes: Partial<MenuItem> = {}): MenuItem => ({
  id,
  categoryId: 'c1',
  name: id,
  priceRsd: 180,
  sku: null,
  isAvailable: true,
  trackStock: false,
  stockQuantity: null,
  ...changes,
});
const category = (id: string, items: MenuItem[] = []): MenuCategory => ({
  id,
  name: id,
  sortOrder: 0,
  items,
});
const refused = (status = 409) => new HttpErrorResponse({ status, error: { message: 'Odbijeno' } });

describe('Brojevi u cenovniku', () => {
  it('čita i ispisuje cele dinare', () => {
    expect([0, 180, 1200, 1234567].map(formatWhole)).toEqual(['0', '180', '1.200', '1.234.567']);
    for (const text of ['1200', '1.200', '1 200', ' 1200 ']) {
      expect(parseWhole(text, 10_000)).toBe(1200);
    }
    for (const text of ['', '-5', '99,5', '99.5', '1.20', 'abc', '10001', '1e3']) {
      expect(parseWhole(text, 10_000)).withContext(text).toBeNull();
    }
  });

  it('zaliha 0 znači da artikla nema, dok se zalihe prate', () => {
    expect(isOffered(item('a', { trackStock: true, stockQuantity: 0 }))).toBeFalse();
    expect(isOffered(item('a', { trackStock: true, stockQuantity: 1 }))).toBeTrue();
    expect(isOffered(item('a', { stockQuantity: 0 }))).toBeTrue();
    expect(isOffered(item('a', { isAvailable: false }))).toBeFalse();
  });
});

describe('Cenovnik', () => {
  let api: jasmine.SpyObj<MenuApi>;

  beforeEach(() => {
    api = jasmine.createSpyObj<MenuApi>('MenuApi', [
      'get',
      'createCategory',
      'renameCategory',
      'reorderCategories',
      'removeCategory',
      'createItem',
      'updateItem',
      'removeItem',
    ]);
    api.get.and.returnValue(of([category('c1', [item('a'), item('b')]), category('c2')]));
    TestBed.configureTestingModule({
      providers: [
        MenuStore,
        { provide: MenuApi, useValue: api },
        { provide: AuthStore, useValue: { user: () => ({ restaurant: { name: 'Kafe Trg' } }) } },
      ],
    });
  });

  describe('MenuStore', () => {
    let store: MenuStore;
    const find = (id: string) =>
      store
        .categories()!
        .flatMap(({ items }) => items)
        .find((candidate) => candidate.id === id)!;

    beforeEach(() => {
      store = TestBed.inject(MenuStore);
      store.load();
    });

    it('brze izmene šalje redom, a odbijenu vraća bez gubitka ostalih', () => {
      const first = new Subject<MenuItem>();
      const second = new Subject<MenuItem>();
      api.updateItem.and.returnValues(first, second);

      store.updateItem(find('a'), { priceRsd: 200 });
      store.updateItem(find('a'), { isAvailable: false });
      expect(find('a')).toEqual(item('a', { priceRsd: 200, isAvailable: false }));
      expect(api.updateItem).toHaveBeenCalledTimes(1);

      first.error(refused());
      expect(find('a')).toEqual(item('a', { isAvailable: false }));
      expect(store.error()).toBe('Odbijeno');
      expect(api.updateItem.calls.mostRecent().args).toEqual(['a', { isAvailable: false }]);

      second.next(item('a', { isAvailable: false }));
      expect(find('a')).toEqual(item('a', { isAvailable: false }));
    });

    it('izmenu iz forme prikazuje tek kada je server prihvati', () => {
      const reply = new Subject<MenuItem>();
      api.updateItem.and.returnValue(reply);
      const done = jasmine.createSpy('done');
      store.updateItem(find('a'), { categoryId: 'c2' }, done);
      expect(find('a').categoryId).toBe('c1');
      reply.next(item('a', { categoryId: 'c2' }));
      expect(store.categories()!.map(({ items }) => items.map(({ id }) => id))).toEqual([
        ['b'],
        ['a'],
      ]);
      expect(done).toHaveBeenCalledOnceWith(true);
    });

    it('brza promena redosleda na kraju šalje poslednje stanje', () => {
      const first = new Subject<void>();
      api.reorderCategories.and.returnValues(first, of(undefined));
      store.moveCategory('c2', -1);
      store.moveCategory('c2', 1);
      store.moveCategory('c2', -1);
      expect(api.reorderCategories).toHaveBeenCalledTimes(1);
      first.next();
      expect(api.reorderCategories.calls.allArgs()).toEqual([[['c2', 'c1']], [['c2', 'c1']]]);
      store.moveCategory('c2', -1);
      expect(api.reorderCategories).toHaveBeenCalledTimes(2);
    });

    it('odbijen redosled vraća stanje sa servera', () => {
      api.reorderCategories.and.returnValue(throwError(() => refused()));
      store.moveCategory('c2', -1);
      expect(store.categories()!.map(({ id }) => id)).toEqual(['c1', 'c2']);
      expect(store.error()).toBe('Odbijeno');
    });

    it('posle brisanja izabrane kategorije bira prvu', () => {
      api.removeCategory.and.returnValue(of(undefined));
      store.select('c2');
      store.removeCategory(store.selected()!);
      expect(store.selected()?.id).toBe('c1');
    });
  });

  describe('MenuPage', () => {
    function open() {
      const fixture = TestBed.createComponent(MenuPage);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
      const change = (selector: string, value: string) => {
        const input = get<HTMLInputElement>(selector);
        input.value = value;
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        return input;
      };
      const addItem = (name: string, price: string) => {
        get<HTMLInputElement>('#new-item').value = name;
        get<HTMLInputElement>('#new-price').value = price;
        get('#new-item').closest('form')!.dispatchEvent(new Event('submit'));
        fixture.detectChanges();
      };
      return { fixture, root, get, change, addItem };
    }

    it('dodaje artikal u izabranu kategoriju i prazni polja', () => {
      api.createItem.and.returnValue(of(item('Moka', { priceRsd: 1200 })));
      const { root, get, addItem } = open();
      addItem(' Moka ', '');
      addItem(' Moka ', '99,5');
      expect(api.createItem).not.toHaveBeenCalled();
      expect(root.textContent).toContain('ceo broj');

      addItem(' Moka ', '1.200');
      expect(api.createItem).toHaveBeenCalledOnceWith({
        categoryId: 'c1',
        name: 'Moka',
        priceRsd: 1200,
      });
      expect(root.textContent).toContain('Moka');
      expect(get<HTMLInputElement>('#new-item').value).toBe('');
    });

    it('menja cenu u redu, a neispravnu vraća', () => {
      api.updateItem.and.returnValue(of(item('a', { priceRsd: 1500 })));
      const { root, change } = open();
      const price = '[aria-label="Cena u dinarima: a"]';
      expect(change(price, '-3').value).toBe('180');
      expect(api.updateItem).not.toHaveBeenCalled();
      expect(root.querySelector('[role=alert]')).not.toBeNull();
      expect(change(price, '1500').value).toBe('1.500');
      expect(api.updateItem).toHaveBeenCalledOnceWith('a', { priceRsd: 1500 });
      expect(root.querySelector('[role=alert]')).toBeNull();
    });

    it('prekidač se vraća kada server odbije izmenu', () => {
      const reply = new Subject<MenuItem>();
      api.updateItem.and.returnValue(reply);
      const { fixture, root, get } = open();
      const toggle = get('[role=switch]');
      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      reply.error(refused());
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      expect(root.textContent).toContain('Odbijeno');
    });

    it('forma traži količinu kada se zalihe prate', () => {
      api.updateItem.and.returnValue(of(item('a', { trackStock: true, stockQuantity: 12 })));
      const { fixture, root, get } = open();
      get('[aria-label="Izmeni: a"]').click();
      fixture.detectChanges();
      get('input[type=checkbox]').click();
      fixture.detectChanges();
      const submit = () => {
        get('app-menu-item-form form').dispatchEvent(new Event('submit'));
        fixture.detectChanges();
      };
      submit();
      expect(api.updateItem).not.toHaveBeenCalled();
      const stock = get<HTMLInputElement>('#item-stock');
      stock.value = '12';
      stock.dispatchEvent(new Event('input'));
      submit();
      expect(api.updateItem.calls.mostRecent().args[1]).toEqual(
        jasmine.objectContaining({ trackStock: true, stockQuantity: 12, sku: null }),
      );
      expect(root.querySelector('app-menu-item-form')).toBeNull();
      expect(get<HTMLInputElement>('[aria-label="Zaliha: a"]').value).toBe('12');
    });
  });
});
