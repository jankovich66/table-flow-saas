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

/** Uređivanje rasporeda je samo za ADMIN; ostalo osoblje ide na svoj panel. */
export const adminGuard: CanActivateFn = () => {
  const router = inject(Router);
  const auth = inject(AuthStore);
  return auth.verify().pipe(
    map((valid) => {
      if (!valid) return router.createUrlTree(['/login']);
      return auth.canManage() || router.createUrlTree(['/staff/dashboard']);
    }),
  );
};

/** Lokal sa svojom kasom nema šta da traži u našoj. */
export const posGuard: CanActivateFn = () => {
  const router = inject(Router);
  const auth = inject(AuthStore);
  return auth.verify().pipe(
    map((valid) => {
      if (!valid) return router.createUrlTree(['/login']);
      return auth.usesBuiltInPos() || router.createUrlTree(['/staff/dashboard']);
    }),
  );
};

/** Prijavljen radnik nema šta da traži na stranici za prijavu. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthStore).user() ? inject(Router).createUrlTree(['/staff/dashboard']) : true;
