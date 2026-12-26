import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ReservationsApi } from '../../core/api/reservations.api';
import { ManagedReservation } from '../../core/models/api.models';
import { ManageReservationPage } from './manage-reservation.page';

const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const reservation = (changes: Partial<ManagedReservation> = {}): ManagedReservation => ({
  restaurantName: 'Kafana',
  restaurantSlug: 'kafana',
  address: 'Trg 1',
  city: 'Niš',
  zoneName: 'Bašta',
  tableNumber: 7,
  startTime: later(180),
  endTime: later(300),
  guestCount: 4,
  guestName: 'Ana',
  status: 'CONFIRMED',
  canCancel: true,
  cancelUntil: later(120),
  ...changes,
});
const failed = (status: number, message: string) =>
  throwError(() => new HttpErrorResponse({ status, error: { message } }));

describe('Stranica za gosta', () => {
  let api: jasmine.SpyObj<ReservationsApi>;
  let fixture: ComponentFixture<ManageReservationPage>;
  let root: HTMLElement;

  beforeEach(() => {
    api = jasmine.createSpyObj<ReservationsApi>('ReservationsApi', ['managed', 'cancelManaged']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ReservationsApi, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tajna' }) } },
        },
      ],
    });
  });

  function render(): void {
    fixture = TestBed.createComponent(ManageReservationPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }
  const click = (text: string) => {
    [...root.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!.click();
    fixture.detectChanges();
  };

  it('otkazuje tek posle potvrde', () => {
    api.managed.and.returnValue(of(reservation()));
    api.cancelManaged.and.returnValue(of(reservation({ status: 'CANCELLED', canCancel: false })));
    render();
    expect(root.textContent).toContain('7 (Bašta)');
    click('Otkaži rezervaciju');
    expect(api.cancelManaged).not.toHaveBeenCalled();
    click('Da, otkaži');
    expect(api.cancelManaged).toHaveBeenCalledOnceWith('tajna');
    expect(root.textContent).toContain('Otkazana');
    expect(root.textContent).toContain('Rezerviši ponovo');
  });

  it('posle roka upućuje gosta na lokal', () => {
    api.managed.and.returnValue(of(reservation({ cancelUntil: later(-1) })));
    render();
    expect(root.textContent).toContain('javi se lokalu');
    expect(root.querySelector('button')).toBeNull();
  });

  it('odbijeno otkazivanje prikazuje razlog i novo stanje', () => {
    api.managed.and.returnValues(of(reservation()), of(reservation({ tableNumber: 9 })));
    api.cancelManaged.and.returnValue(failed(409, 'Promenjena je'));
    render();
    click('Otkaži rezervaciju');
    click('Da, otkaži');
    expect(root.textContent).toContain('Promenjena je');
    expect(root.textContent).toContain('9 (Bašta)');
  });

  it('nepoznat link javlja grešku', () => {
    api.managed.and.returnValue(failed(404, 'Rezervacija nije pronađena'));
    render();
    expect(root.textContent).toContain('Rezervacija nije pronađena');
  });
});
