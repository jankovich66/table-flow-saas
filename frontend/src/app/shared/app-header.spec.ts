import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthStore } from '../core/auth/auth.store';
import { AppHeader } from './app-header';

describe('AppHeader', () => {
  const logout = jasmine.createSpy('logout');
  const usesBuiltInPos = signal(true);
  let router: Router;

  async function logoutFrom(url: string): Promise<void> {
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(AppHeader);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    logout.calls.reset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', children: [] },
          { path: 'panel', children: [] },
          { path: 'izmene', children: [], canDeactivate: [() => false] },
        ]),
        {
          provide: AuthStore,
          useValue: { user: signal({ id: 'u1' }), canManage: signal(true), usesBuiltInPos, logout },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('odjavljuje i sa početne strane i iz panela', async () => {
    await logoutFrom('/');
    expect(logout).toHaveBeenCalledTimes(1);
    await logoutFrom('/panel');
    expect(logout).toHaveBeenCalledTimes(2);
    expect(router.url).toBe('/');
  });

  it('lokal sa svojom kasom nema link do naše', () => {
    const fixture = TestBed.createComponent(AppHeader);
    const link = () => (fixture.nativeElement as HTMLElement).querySelector('[href="/pos"]');
    fixture.detectChanges();
    expect(link()).not.toBeNull();
    usesBuiltInPos.set(false);
    fixture.detectChanges();
    expect(link()).toBeNull();
    usesBuiltInPos.set(true);
  });

  it('ne odjavljuje kada korisnik ostane zbog nesačuvanih izmena', async () => {
    await logoutFrom('/izmene');
    expect(logout).not.toHaveBeenCalled();
    expect(router.url).toBe('/izmene');
  });
});
