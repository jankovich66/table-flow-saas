import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { errorStatus } from '../api/api-error';
import { AuthStore } from './auth.store';

/** Dodaje token samo zahtevima ka našem API-ju; 401 vraća na prijavu. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  const token = auth.token();
  if (!token || !request.url.startsWith(`${environment.apiUrl}/`)) return next(request);

  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    tap({
      error: (error: unknown) => {
        // Kasni odgovor na stari token ne sme da obori novu prijavu.
        if (errorStatus(error) === 401 && auth.token() === token) {
          auth.logout();
          void router.navigate(['/login']);
        }
      },
    }),
  );
};
