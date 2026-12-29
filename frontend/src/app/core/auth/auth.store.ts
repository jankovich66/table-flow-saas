import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, map, Observable, of, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { errorStatus } from '../api/api-error';
import { LoginResponse, RegisterRestaurantRequest, StaffUser } from '../models/api.models';

const STORAGE_KEY = 'table-flow.session';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly http = inject(HttpClient);
  private readonly session = signal<LoginResponse | null>(readSession());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');
  /** Stranice za administratora traže lozinku; PIN za njih nije dovoljan. */
  readonly canManage = computed(() => this.isAdmin() && !this.user()?.posOnly);
  /** Lokal koji koristi svoju kasu ne vidi našu. */
  readonly usesBuiltInPos = computed(() => this.user()?.restaurant.posMode !== 'EXTERNAL');
  readonly token = computed(() => this.session()?.accessToken ?? null);

  login(email: string, password: string): Observable<StaffUser> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap((session) => this.store(session)),
        map(({ user }) => user),
      );
  }

  /** Otvara nov restoran; vlasnik je odmah prijavljen. */
  register(request: RegisterRestaurantRequest): Observable<StaffUser> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/auth/register-restaurant`, request)
      .pipe(
        tap((session) => this.store(session)),
        map(({ user }) => user),
      );
  }

  /** Drugi radnik istog lokala preuzima kasu svojim PIN-om. */
  switchOperator(pin: string): Observable<StaffUser> {
    return this.http.post<LoginResponse>(`${environment.apiUrl}/pos/operator`, { pin }).pipe(
      tap((session) => this.store(session)),
      map(({ user }) => user),
    );
  }

  logout(): void {
    this.store(null);
  }

  /** Osvežava podatke o radniku; false samo ako prijava više ne važi. */
  verify(): Observable<boolean> {
    const session = this.session();
    if (!session) return of(false);
    return this.http.get<StaffUser>(`${environment.apiUrl}/auth/me`).pipe(
      map((user) => {
        this.store({ ...session, user });
        return true;
      }),
      // Bez veze sa serverom stranica se otvara i sama prikazuje grešku.
      catchError((error: unknown) => of(errorStatus(error) !== 401)),
    );
  }

  private store(session: LoginResponse | null): void {
    this.session.set(session);
    try {
      if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Bez skladišta prijava traje do zatvaranja taba.
    }
  }
}

function readSession(): LoginResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const session = raw ? (JSON.parse(raw) as LoginResponse) : null;
    return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
  } catch {
    return null;
  }
}
