import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { LayoutZone, SaveLayoutRequest } from '../../core/models/api.models';
import { FloorEditorPage } from './floor-editor.page';

const LAYOUT = `${environment.apiUrl}/restaurants/my/layout`;
const SAVE = `${environment.apiUrl}/restaurants/my/zones/sala/layout`;

describe('Čuvanje elemenata mape', () => {
  let http: HttpTestingController;
  let page: ComponentFixture<FloorEditorPage>;

  const empty: LayoutZone = {
    id: 'sala',
    name: 'Sala',
    layoutVersion: 1,
    tables: [],
    fixtures: [],
  };
  const host = () => page.nativeElement as HTMLElement;
  const drawn = () =>
    [...host().querySelectorAll('[data-fixture]')]
      .map((element) => element.getAttribute('data-fixture'))
      .sort();

  function open(zone: LayoutZone): void {
    page = TestBed.createComponent(FloorEditorPage);
    http.expectOne(LAYOUT).flush([zone]);
    page.detectChanges();
  }

  function click(text: string): void {
    const button = [...host().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === text,
    );
    if (!button || button.disabled) throw new Error(`Dugme nije dostupno: ${text}`);
    button.click();
    page.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('šalje sva četiri elementa i prikazuje ih posle ponovnog otvaranja', () => {
    open(empty);
    click('Šank');
    click('Ulaz');
    click('Toalet');
    click('Zid');
    click('90°');
    click('Sačuvaj raspored');

    const request = http.expectOne(SAVE);
    const { fixtures } = request.request.body as SaveLayoutRequest;
    expect(fixtures.map((f) => f.type).sort()).toEqual(['BAR', 'ENTRANCE', 'RESTROOM', 'WALL']);
    expect(fixtures.find((f) => f.type === 'WALL')?.rotation).toBe(90);
    for (const fixture of fixtures) {
      // Tačno polja koja server poznaje; ostala bi odbio.
      expect(Object.keys(fixture).sort()).toEqual([
        'height',
        'label',
        'rotation',
        'type',
        'width',
        'x',
        'y',
      ]);
      const { x, y, width, height, rotation } = fixture;
      expect([x, y, width, height, rotation].every(Number.isFinite)).toBeTrue();
    }

    const saved = {
      ...empty,
      layoutVersion: 2,
      fixtures: fixtures.map((fixture, i) => ({ ...fixture, id: `f${i}` })),
    };
    request.flush(saved);
    page.detectChanges();
    expect(host().textContent).toContain('Raspored je sačuvan');
    expect(drawn()).toEqual(['BAR', 'ENTRANCE', 'RESTROOM', 'WALL']);

    page.destroy();
    open(saved);
    expect(drawn()).toEqual(['BAR', 'ENTRANCE', 'RESTROOM', 'WALL']);
  });
});
