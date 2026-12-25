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
        class="flex h-14 items-center justify-between gap-4 px-4 sm:px-6"
      >
        <a routerLink="/" class="text-lg font-extrabold tracking-tight text-white">Table Flow</a>
        <div class="flex items-center gap-5 text-sm font-semibold">
          @if (auth.user()) {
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

  protected logout(): void {
    this.auth.logout();
    void this.router.navigate(['/']);
  }
}
