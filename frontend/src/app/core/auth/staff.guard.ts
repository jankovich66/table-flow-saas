import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthStore } from './auth.store';

export const staffGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthStore)
    .verify()
    .pipe(map((valid) => valid || router.createUrlTree(['/login'])));
};

/** Prijavljen radnik nema šta da traži na stranici za prijavu. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthStore).user() ? inject(Router).createUrlTree(['/staff/dashboard']) : true;
