import { TestBed } from '@angular/core/testing';
import { RestaurantImage } from './restaurant-image';

describe('RestaurantImage', () => {
  function render(imageUrl: string | null) {
    const fixture = TestBed.createComponent(RestaurantImage);
    fixture.componentRef.setInput('name', 'Kafana „Kod“ Đoke');
    fixture.componentRef.setInput('imageUrl', imageUrl);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('bez slike prikazuje inicijale', () => {
    const { host } = render(null);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent?.trim()).toBe('KĐ');
  });

  it('slika koja ne može da se učita prelazi na crtež, a nova se ponovo pokušava', () => {
    const { fixture, host } = render('data:image/png;base64,AAAA');
    host.querySelector('img')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(host.querySelector('[data-fallback]')).not.toBeNull();

    fixture.componentRef.setInput('imageUrl', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    fixture.detectChanges();
    expect(host.querySelector('img')).not.toBeNull();
  });
});
