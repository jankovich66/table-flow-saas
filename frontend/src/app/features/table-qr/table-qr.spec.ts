import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TableQrApi } from '../../core/api/table-qr.api';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { AuthStore } from '../../core/auth/auth.store';
import { TableQr, VenueSettings } from '../../core/models/api.models';
import { TableQrPage } from './table-qr.page';

const table = (tableNumber: number, zoneName: string): TableQr => ({
  tableId: `t${tableNumber}`,
  tableNumber,
  zoneName,
  qrToken: String(tableNumber).repeat(32),
});

describe('QR nalepnice', () => {
  let api: jasmine.SpyObj<TableQrApi>;

  function render() {
    const fixture = TestBed.createComponent(TableQrPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const click = (text: string) => {
      [...root.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!.click();
      fixture.detectChanges();
    };
    const stickers = () =>
      [...root.querySelectorAll('svg')].map((svg) => svg.getAttribute('aria-label'));
    return { root, click, stickers };
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<TableQrApi>('TableQrApi', ['list', 'regenerate']);
    api.list.and.returnValue(of([table(1, 'Sala'), table(2, 'Sala'), table(3, 'Bašta')]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: TableQrApi, useValue: api },
        {
          provide: VenueSettingsApi,
          useValue: { get: () => of({ qrCheckInEnabled: false } as VenueSettings) },
        },
        { provide: AuthStore, useValue: { user: () => ({ restaurant: { name: 'Kafana' } }) } },
      ],
    });
  });

  it('bira stolove po zoni i štampa samo nalepnice', () => {
    const { root, click, stickers } = render();
    expect(root.textContent).toContain('je isključena');
    expect(stickers().length).toBe(3);
    click('Isključi sve');
    expect(stickers()).toEqual(['QR kod za sto 3']);

    const print = spyOn(window, 'print').and.callFake(() => {
      const sheet = document.querySelector('.print-sheet')!;
      expect(sheet.querySelectorAll('svg').length).toBe(1);
      expect(sheet.textContent).toContain('Sto 3');
      expect(document.body.classList).toContain('printing-sheet');
    });
    click('Odštampaj');
    expect(print).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.querySelector('.print-sheet')).toBeNull();
  });

  it('menja QR kod tek posle potvrde', () => {
    api.regenerate.and.returnValue(of({ ...table(1, 'Sala'), qrToken: 'a'.repeat(32) }));
    const { root, click } = render();
    const drawn = () => root.querySelector('svg path')!.getAttribute('d');
    const before = drawn();
    click('Zameni QR kod');
    expect(api.regenerate).not.toHaveBeenCalled();
    click('Napravi nov');
    expect(api.regenerate).toHaveBeenCalledOnceWith('t1');
    expect(drawn()).not.toBe(before);
    expect(root.textContent).toContain('Sto 1 ima nov QR kod');
  });
});
