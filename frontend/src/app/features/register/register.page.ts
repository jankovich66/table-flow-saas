import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { AccountFields, createAccountForm, isComplete } from '../../shared/account-fields';
import { createVenueForm, VenueFields, venueFormError } from '../../shared/venue-fields';

@Component({
  selector: 'app-register-page',
  imports: [AccountFields, ReactiveFormsModule, RouterLink, VenueFields],
  template: `
    <main class="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <h1
        #heading
        tabindex="-1"
        class="text-3xl font-extrabold tracking-tight text-balance text-white outline-none"
      >
        {{ step() === 1 ? 'Otvori svoj lokal' : 'Podaci o lokalu' }}
      </h1>
      <p class="mt-2 text-slate-400">
        @if (step() === 1) {
          Korak 1 od 2: nalog kojim upravljaš lokalom.
        } @else {
          Korak 2 od 2: ovo vide gosti kada biraju gde će.
        }
      </p>

      @if (step() === 1) {
        <form (submit)="next($event)" class="mt-8" novalidate>
          <app-account-fields [form]="owner" [own]="true" />
          @if (error(); as message) {
            <p role="alert" class="mt-4 text-rose-300">{{ message }}</p>
          }
          <button type="submit" class="btn-primary mt-6 w-full">Nastavi</button>
          <p class="mt-6 text-slate-400">
            Već imaš nalog?
            <a routerLink="/login" class="font-semibold text-slate-100 underline underline-offset-4"
              >Prijavi se</a
            >
          </p>
        </form>
      } @else {
        <form [formGroup]="restaurant" (ngSubmit)="submit()" class="mt-8 space-y-5" novalidate>
          <app-venue-fields [form]="restaurant" />
          @if (error(); as message) {
            <p role="alert" class="text-rose-300">{{ message }}</p>
          }
          <div class="flex gap-3">
            <button type="button" class="btn-secondary" [disabled]="submitting()" (click)="goTo(1)">
              Nazad
            </button>
            <button type="submit" class="btn-primary flex-1" [disabled]="submitting()">
              {{ submitting() ? 'Otvaranje…' : 'Otvori lokal' }}
            </button>
          </div>
        </form>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly owner = createAccountForm();
  protected readonly restaurant = createVenueForm();
  protected readonly step = signal<1 | 2>(1);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected next(event: Event): void {
    event.preventDefault();
    if (isComplete(this.owner)) this.goTo(2);
  }

  protected goTo(step: 1 | 2): void {
    this.error.set(null);
    this.step.set(step);
    this.heading().nativeElement.focus();
  }

  protected submit(): void {
    if (this.submitting()) return;
    if (this.restaurant.invalid) {
      this.error.set(venueFormError(this.restaurant));
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.auth
      .register({ owner: this.owner.getRawValue(), restaurant: this.restaurant.getRawValue() })
      .subscribe({
        next: () => void this.router.navigate(['/admin/floor-editor']),
        error: (error: unknown) => {
          this.submitting.set(false);
          // Zauzet email se ispravlja u prvom koraku.
          if (errorStatus(error) === 409) this.goTo(1);
          this.error.set(errorMessage(error));
        },
      });
  }
}
