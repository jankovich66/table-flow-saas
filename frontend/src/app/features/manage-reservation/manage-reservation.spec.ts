import { HttpErrorResponse } from '@angular/common/http';
import {
  ComponentFixture,
  discardPeriodicTasks,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ReservationsApi } from '../../core/api/reservations.api';
import { ManagedReservation } from '../../core/models/api.models';
import { formatTime } from '../../core/time/slot';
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
  code: '4958',
  arrivalDeadline: later(195),
  waitingForTable: false,
  ...changes,
});
const failed = (status: number, message: string) =>
  throwError(() => new HttpErrorResponse({ status, error: { message } }));

describe('Stranica za gosta', () => {
  let api: jasmine.SpyObj<ReservationsApi>;
  let fixture: ComponentFixture<ManageReservationPage>;
  let root: HTMLElement;

  afterEach(() => localStorage.clear());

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

  it('prikazuje kod i rok, i pamti samo kod i termin', () => {
    const shown = reservation();
    api.managed.and.returnValue(of(shown));
    render();
    expect(root.textContent).toContain('49 58');
    expect(root.textContent).toContain(`Sto čuvamo do ${formatTime(shown.arrivalDeadline!)}`);
    const saved = localStorage.getItem('table-flow.codes')!;
    expect(JSON.parse(saved)).toEqual([
      {
        restaurantSlug: 'kafana',
        code: '4958',
        startTime: shown.startTime,
        endTime: shown.endTime,
      },
    ]);
  });

  it('sama se osvežava dok rezervacija traje', fakeAsync(() => {
    api.managed.and.returnValues(
      of(reservation({ startTime: later(-5), waitingForTable: true, arrivalDeadline: null })),
      failed(500, 'Prolazno'),
      of(reservation({ status: 'NO_SHOW', code: null, canCancel: false })),
    );
    render();
    expect(root.textContent).toContain('rok za dolazak ne teče');
    tick(30_000);
    fixture.detectChanges();
    expect(root.textContent).toContain('49 58');
    expect(root.textContent).not.toContain('Prolazno');
    tick(30_000);
    fixture.detectChanges();
    expect(root.textContent).toContain('javi se konobaru');
    expect(root.textContent).not.toContain('49 58');
    tick(60_000);
    expect(api.managed).toHaveBeenCalledTimes(3);
    fixture.destroy();
    discardPeriodicTasks();
  }));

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
    expect(localStorage.getItem('table-flow.codes')).toBeNull();
  });

  it('posle roka upućuje gosta na lokal', () => {
    api.managed.and.returnValue(of(reservation({ cancelUntil: later(-1) })));
    render();
    expect(root.textContent).toContain('javi se lokalu');
    expect(root.textContent).not.toContain('Otkaži rezervaciju');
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
