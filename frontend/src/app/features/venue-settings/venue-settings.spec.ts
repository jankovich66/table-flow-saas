import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { AuthStore } from '../../core/auth/auth.store';
import { VenueSettings } from '../../core/models/api.models';
import { createVenueForm, suggestForType, VenueForm } from '../../shared/venue-fields';
import { upcomingWarning, VenueSettingsPage } from './venue-settings.page';

const venue: VenueSettings = {
  id: 'r1',
  name: 'Kafana',
  slug: 'kafana',
  description: 'Opis',
  address: 'Ulica 1',
  city: 'Niš',
  openingTime: '09:00',
  closingTime: '23:00',
  lastSeatingTime: '22:00',
  defaultReservationDurationMinutes: 75,
  imageUrl: null,
  venueType: 'RESTAURANT',
  bookingMode: 'RESERVATIONS_AND_LIVE',
  noShowGraceMinutes: 15,
  qrCheckInEnabled: false,
  upcomingReservations: 0,
  upcomingOutsideHours: 0,
  posMode: 'BUILT_IN',
  externalPosKeyActive: false,
  externalPosLastSyncAt: null,
};

describe('Predlozi za vrstu lokala', () => {
  const choose = (form: VenueForm, type: 'RESTAURANT' | 'CAFE') => {
    form.controls.venueType.setValue(type);
    suggestForType(form);
    const { bookingMode, defaultReservationDurationMinutes: minutes } = form.getRawValue();
    return [bookingMode, minutes];
  };

  it('kafić predlaže rad uživo i 60 minuta', () => {
    const form = createVenueForm();
    expect(choose(form, 'CAFE')).toEqual(['LIVE_ONLY', 60]);
    expect(choose(form, 'RESTAURANT')).toEqual(['RESERVATIONS_AND_LIVE', 120]);
  });

  it('povratak na sačuvanu vrstu vraća sačuvane vrednosti', () => {
    const form = createVenueForm(venue);
    expect(choose(form, 'CAFE')).toEqual(['LIVE_ONLY', 60]);
    expect(choose(form, 'RESTAURANT')).toEqual(['RESERVATIONS_AND_LIVE', 75]);
  });

  it('ne menja ono što je vlasnik sam izabrao', () => {
    const form = createVenueForm();
    form.controls.bookingMode.markAsDirty();
    form.controls.defaultReservationDurationMinutes.setValue(90);
    form.controls.defaultReservationDurationMinutes.markAsDirty();
    expect(choose(form, 'CAFE')).toEqual(['RESERVATIONS_AND_LIVE', 90]);
  });
});

describe('VenueSettingsPage', () => {
  let api: jasmine.SpyObj<VenueSettingsApi>;
  const verify = jasmine.createSpy('verify').and.returnValue(of(true));

  function open() {
    const fixture = TestBed.createComponent(VenueSettingsPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const type = (id: string, value: string) => {
      const input = root.querySelector<HTMLInputElement>('#' + id)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = () => {
      root.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    return { fixture, root, type, submit, page: fixture.componentInstance };
  }

  beforeEach(() => {
    verify.calls.reset();
    api = jasmine.createSpyObj<VenueSettingsApi>('VenueSettingsApi', [
      'get',
      'update',
      'createPosKey',
      'revokePosKey',
    ]);
    api.get.and.returnValue(of(venue));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VenueSettingsApi, useValue: api },
        { provide: AuthStore, useValue: { verify } },
      ],
    });
  });

  it('menja rok za dolazak i uključuje QR potvrdu', () => {
    api.update.and.returnValue(of({ ...venue, noShowGraceMinutes: null, qrCheckInEnabled: true }));
    const { fixture, root, submit } = open();
    const grace = root.querySelector<HTMLSelectElement>('#grace')!;
    expect(grace.selectedOptions[0].textContent).toContain('15 minuta');
    grace.selectedIndex = grace.options.length - 1;
    grace.dispatchEvent(new Event('change'));
    root.querySelector<HTMLInputElement>('[formControlName=qrCheckInEnabled]')!.click();
    fixture.detectChanges();
    submit();
    expect(api.update.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        name: 'Kafana',
        noShowGraceMinutes: null,
        qrCheckInEnabled: true,
      }),
    );
    expect(root.textContent).toContain('Podešavanja su sačuvana');
  });

  it('čuva izmene, a ispražnjena polja briše', () => {
    api.update.and.returnValue(of({ ...venue, name: 'Nova', description: null }));
    const { root, type, submit, page } = open();
    expect(root.querySelector<HTMLSelectElement>('#duration')!.selectedOptions[0].text).toContain(
      '75',
    );
    type('restaurant-name', 'Nova');
    type('description', ' ');
    type('last-seating', '');
    submit();

    const [sent] = api.update.calls.mostRecent().args;
    expect(sent).toEqual(
      jasmine.objectContaining({
        name: 'Nova',
        description: null,
        lastSeatingTime: null,
        imageUrl: null,
        defaultReservationDurationMinutes: 75,
      }),
    );
    expect(root.textContent).toContain('Podešavanja su sačuvana.');
    expect(verify).toHaveBeenCalled();
    expect(page.confirmDiscard()).toBeTrue();
  });

  it('ključ se pravi tek posle prelaska na svoju kasu', () => {
    api.update.and.returnValue(of({ ...venue, posMode: 'EXTERNAL' }));
    api.createPosKey.and.returnValue(of({ key: 'tfk_tajna' }));
    const { fixture, root, submit, type } = open();
    const button = (text: string) =>
      [...root.querySelectorAll('button')].find((b) => b.textContent!.includes(text));
    root.querySelector<HTMLInputElement>('[value=EXTERNAL]')!.click();
    fixture.detectChanges();
    expect(button('Napravi ključ')).toBeUndefined();
    expect(root.textContent).toContain('Prvo sačuvaj izmene');
    submit();
    expect(api.update.calls.mostRecent().args[0].posMode).toBe('EXTERNAL');

    type('restaurant-name', 'Nesačuvano');
    button('Napravi ključ')!.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('#pos-key')!.value).toBe('tfk_tajna');
    expect(root.querySelector<HTMLInputElement>('#restaurant-name')!.value).toBe('Nesačuvano');
    expect(root.textContent).toContain('kasa se još nije javila');
  });

  it('poništavanje ključa traži potvrdu', () => {
    const lastSync = new Date().toISOString();
    api.get.and.returnValue(
      of({
        ...venue,
        posMode: 'EXTERNAL',
        externalPosKeyActive: true,
        externalPosLastSyncAt: lastSync,
      }),
    );
    api.revokePosKey.and.returnValue(of(undefined));
    const { fixture, root } = open();
    expect(root.textContent).toContain('Kasa je povezana');
    const press = () => {
      [...root.querySelectorAll('button')]
        .find((b) => b.textContent!.includes('Poništi ključ'))!
        .click();
      fixture.detectChanges();
    };
    press();
    expect(api.revokePosKey).not.toHaveBeenCalled();
    press();
    expect(api.revokePosKey).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('Kasa nije povezana');
  });

  it('greška servera ostavlja unete izmene', () => {
    api.update.and.returnValue(throwError(() => new Error('x')));
    const ask = spyOn(window, 'confirm').and.returnValue(false);
    const { root, type, submit, page } = open();
    type('restaurant-name', 'Nova');
    submit();
    const input = root.querySelector<HTMLInputElement>('#restaurant-name')!;
    expect(input.value).toBe('Nova');
    expect(input.disabled).toBeFalse();
    expect(root.querySelector('[role=alert]')).not.toBeNull();
    expect(page.confirmDiscard()).toBeFalse();
    expect(ask).toHaveBeenCalled();
  });

  it('ne šalje neispravan obrazac', () => {
    const { type, submit } = open();
    type('restaurant-name', '  ');
    submit();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('upozorava na ranije potvrđene rezervacije', () => {
    expect(upcomingWarning({ ...venue, upcomingReservations: 3 })).toBeNull();
    expect(upcomingWarning({ ...venue, upcomingOutsideHours: 2 })).toContain('2');
    expect(
      upcomingWarning({ ...venue, bookingMode: 'LIVE_ONLY', upcomingReservations: 3 }),
    ).toContain('3');
  });
});
