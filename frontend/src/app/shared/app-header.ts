import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../core/auth/auth.store';

@Component({
  selector: 'app-header',
  imports: [RouterLink],
  template: `
    <header class="border-b border-slate-800">
      <nav
        aria-label="Glavna navigacija"
        class="flex h-14 items-center justify-between gap-3 px-4 whitespace-nowrap sm:px-6"
      >
        <a routerLink="/" class="font-extrabold tracking-tight text-white sm:text-lg">Table Flow</a>
        <div class="flex items-center gap-3 text-sm font-semibold sm:gap-5">
          @if (auth.user()) {
            @if (auth.isAdmin()) {
              <a routerLink="/admin/floor-editor" class="py-2 text-slate-200 hover:text-white"
                >Uredi salu</a
              >
            }
            <a routerLink="/staff/dashboard" class="py-2 text-slate-200 hover:text-white"
              >Konobar panel</a
            >
            <button type="button" class="py-2 text-slate-400 hover:text-white" (click)="logout()">
              Odjavi se
            </button>
          } @else {
            <a routerLink="/login" class="py-2 text-slate-300 hover:text-white"
              >Prijava za osoblje</a
            >
          }
        </div>
      </nav>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppHeader {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    // Prvo odlazak: korisnik može da ostane zbog nesačuvanih izmena.
    const left = await this.router.navigate(['/']);
    if (left !== false) this.auth.logout();
  }
}
