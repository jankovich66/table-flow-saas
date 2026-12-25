import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="mx-auto max-w-sm px-4 py-12 sm:py-20">
      <h1 class="text-3xl font-extrabold tracking-tight text-white">Prijava za osoblje</h1>
      <p class="mt-2 text-slate-400">Za konobare i menadžere restorana.</p>

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 space-y-5" novalidate>
        <div>
          <label for="email" class="field-label">Email</label>
          <input
            id="email"
            type="email"
            class="field"
            autocomplete="username"
            formControlName="email"
          />
        </div>
        <div>
          <label for="password" class="field-label">Lozinka</label>
          <input
            id="password"
            type="password"
            class="field"
            autocomplete="current-password"
            formControlName="password"
          />
        </div>
        @if (error(); as message) {
          <p role="alert" class="text-rose-300">{{ message }}</p>
        }
        <button type="submit" class="btn-primary w-full" [disabled]="submitting()">
          {{ submitting() ? 'Prijavljivanje…' : 'Prijavi se' }}
        </button>
      </form>
      <p class="mt-8 text-slate-400">
        Imaš restoran, a nemaš nalog?
        <a routerLink="/register" class="font-semibold text-slate-100 underline underline-offset-4"
          >Otvori restoran</a
        >
      </p>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.submitting()) return;
    if (this.form.invalid) {
      this.error.set('Upiši ispravan email i lozinku.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => void this.router.navigate(['/staff/dashboard']),
      error: (error: unknown) => {
        this.submitting.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
