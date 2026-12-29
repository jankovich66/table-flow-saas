import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { LoginResponse } from '../models/api.models';
import { authInterceptor } from './auth.interceptor';
import { AuthStore } from './auth.store';

const API = environment.apiUrl;
const session: LoginResponse = {
  accessToken: 'token-1',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  user: {
    id: 'u1',
    email: 'staff@test.rs',
    name: 'Osoblje',
    role: 'STAFF',
    restaurant: { id: 'r1', name: 'Test', slug: 'test', posMode: 'BUILT_IN' },
    posOnly: false,
  },
};

describe('Prijava', () => {
  const navigate = jasmine.createSpy('navigate').and.resolveTo(true);
  let http: HttpTestingController;

  function setup(): AuthStore {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthStore);
  }

  function login(auth: AuthStore): void {
    auth.login('staff@test.rs', 'x').subscribe();
    http.expectOne(`${API}/auth/login`).flush(session);
  }

  beforeEach(() => {
    localStorage.clear();
    navigate.calls.reset();
  });
  afterEach(() => localStorage.clear());

  it('šalje token samo našem API-ju', () => {
    login(setup());
    const client = TestBed.inject(HttpClient);
    client.get(`${API}/reservations`).subscribe();
    client.get('https://example.com/x').subscribe();
    client.get(`${API}.example.com/x`).subscribe();

    const header = (url: string) => http.expectOne(url).request.headers.get('Authorization');
    expect(header(`${API}/reservations`)).toBe('Bearer token-1');
    expect(header('https://example.com/x')).toBeNull();
    expect(header(`${API}.example.com/x`)).toBeNull();
  });

  it('401 odjavljuje i vraća na prijavu', () => {
    const auth = setup();
    login(auth);
    TestBed.inject(HttpClient)
      .get(`${API}/reservations`)
      .subscribe({ error: () => undefined });
    http.expectOne(`${API}/reservations`).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(auth.user()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('pogrešna lozinka ne preusmerava', () => {
    const auth = setup();
    auth.login('a@b.rs', 'x').subscribe({ error: () => undefined });
    http.expectOne(`${API}/auth/login`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('učitava sačuvanu prijavu, ali ne i isteklu', () => {
    localStorage.setItem('table-flow.session', JSON.stringify(session));
    expect(setup().user()?.name).toBe('Osoblje');

    TestBed.resetTestingModule();
    const expired = { ...session, expiresAt: new Date(Date.now() - 1000).toISOString() };
    localStorage.setItem('table-flow.session', JSON.stringify(expired));
    expect(setup().user()).toBeNull();
  });

  it('provera propušta kada server nije dostupan, a odbija na 401', () => {
    const auth = setup();
    login(auth);
    const results: boolean[] = [];
    auth.verify().subscribe((ok) => results.push(ok));
    http.expectOne(`${API}/auth/me`).error(new ProgressEvent('error'));
    auth.verify().subscribe((ok) => results.push(ok));
    http.expectOne(`${API}/auth/me`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(results).toEqual([true, false]);
  });
});
