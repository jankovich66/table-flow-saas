import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TableQrApi } from '../../core/api/table-qr.api';
import { ScannedTable } from '../../core/models/api.models';
import { rememberCode } from '../../core/saved-codes';
import { TableCheckInPage } from './table-check-in.page';

const scanned: ScannedTable = {
  restaurantName: 'Kafana',
  restaurantSlug: 'kafana',
  zoneName: 'Bašta',
  tableNumber: 5,
  enabled: true,
};
const inMinutes = (count: number) => new Date(Date.now() + count * 60_000).toISOString();

describe('Potvrda dolaska preko QR koda', () => {
  let api: jasmine.SpyObj<TableQrApi>;
  let fixture: ComponentFixture<TableCheckInPage>;
  let root: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    api = jasmine.createSpyObj<TableQrApi>('TableQrApi', ['scan', 'checkIn']);
    api.scan.and.returnValue(of(scanned));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: TableQrApi, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tajna' }) } },
        },
      ],
    });
  });
  afterEach(() => localStorage.clear());

  function render(): void {
    fixture = TestBed.createComponent(TableCheckInPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }
  const input = () => root.querySelector<HTMLInputElement>('#code')!;
  const submit = (code = input().value) => {
    input().value = code;
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  it('na telefonu sa kog je rezervisano kod je već upisan', () => {
    rememberCode({
      restaurantSlug: 'kafana',
      code: '4958',
      startTime: inMinutes(5),
      endTime: inMinutes(95),
    });
    api.checkIn.and.returnValue(
      of({
        restaurantName: 'Kafana',
        tableNumber: 5,
        startTime: inMinutes(0),
        endTime: inMinutes(95),
        guestCount: 2,
      }),
    );
    render();
    expect(input().value).toBe('49 58');
    submit();
    expect(api.checkIn).toHaveBeenCalledOnceWith('tajna', '4958');
    expect(root.textContent).toContain('Dolazak je potvrđen');
    expect(input()).toBeNull();
  });

  it('nepotpun kod ne šalje, a odbijen prikazuje razlog', () => {
    api.checkIn.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { message: 'Tvoj sto je 7.' } }),
      ),
    );
    render();
    submit('49');
    expect(api.checkIn).not.toHaveBeenCalled();
    expect(root.textContent).toContain('četiri cifre');
    submit('4958');
    expect(root.textContent).toContain('Tvoj sto je 7.');
    expect(input().value).toBe('4958');
  });

  it('isključen QR upućuje na konobara', () => {
    api.scan.and.returnValue(of({ ...scanned, enabled: false }));
    render();
    expect(root.querySelector('form')).toBeNull();
    expect(root.textContent).toContain('Reci konobaru kod');
  });
});
