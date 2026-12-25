import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { AccountFields, createAccountForm, isComplete } from '../../shared/account-fields';
import { RestaurantImage } from '../../shared/restaurant-image';

const REQUIRED_TEXT = [Validators.required, Validators.pattern(/\S/)];

@Component({
  selector: 'app-register-page',
  imports: [AccountFields, ReactiveFormsModule, RestaurantImage, RouterLink],
  template: `
    <main class="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <h1
        #heading
        tabindex="-1"
        class="text-3xl font-extrabold tracking-tight text-balance text-white outline-none"
      >
        {{ step() === 1 ? 'Otvori svoj restoran' : 'Podaci o restoranu' }}
      </h1>
      <p class="mt-2 text-slate-400">
        @if (step() === 1) {
          Korak 1 od 2: nalog kojim upravljaš restoranom.
        } @else {
          Korak 2 od 2: ovo vide gosti kada biraju restoran.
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
          <div>
            <label for="restaurant-name" class="field-label">Naziv restorana</label>
            <input
              id="restaurant-name"
              class="field"
              autocomplete="organization"
              formControlName="name"
            />
          </div>
          <div class="grid gap-5 sm:grid-cols-[1fr_1.5fr]">
            <div>
              <label for="restaurant-city" class="field-label">Grad</label>
              <input
                id="restaurant-city"
                class="field"
                autocomplete="address-level2"
                formControlName="city"
              />
            </div>
            <div>
              <label for="restaurant-address" class="field-label">Adresa</label>
              <input
                id="restaurant-address"
                class="field"
                autocomplete="street-address"
                formControlName="address"
              />
            </div>
          </div>
          <div class="grid grid-cols-2 items-end gap-5">
            <div>
              <label for="opening" class="field-label">Otvara se</label>
              <input id="opening" type="time" class="field" formControlName="openingTime" />
            </div>
            <div>
              <label for="closing" class="field-label">Zatvara se</label>
              <input id="closing" type="time" class="field" formControlName="closingTime" />
            </div>
            <div>
              <label for="duration" class="field-label">Trajanje rezervacije</label>
              <select
                id="duration"
                class="field"
                formControlName="defaultReservationDurationMinutes"
              >
                @for (minutes of durations; track minutes) {
                  <option [ngValue]="minutes">{{ minutes }} minuta</option>
                }
              </select>
            </div>
            <div>
              <label for="last-seating" class="field-label">Poslednji prijem (nije obavezan)</label>
              <input
                id="last-seating"
                type="time"
                class="field"
                formControlName="lastSeatingTime"
              />
            </div>
          </div>
          <div>
            <label for="description" class="field-label">Kratak opis (nije obavezan)</label>
            <textarea
              id="description"
              rows="3"
              maxlength="500"
              class="field h-auto py-2.5"
              formControlName="description"
            ></textarea>
          </div>
          <div>
            <label for="image" class="field-label">Link slike (nije obavezan)</label>
            <input
              id="image"
              type="url"
              class="field"
              placeholder="https://"
              formControlName="imageUrl"
            />
            <app-restaurant-image
              class="mt-3 h-36 rounded-xl"
              [name]="restaurant.controls.name.value || 'Restoran'"
              [imageUrl]="previewUrl()"
            />
          </div>
          @if (error(); as message) {
            <p role="alert" class="text-rose-300">{{ message }}</p>
          }
          <div class="flex gap-3">
            <button type="button" class="btn-secondary" [disabled]="submitting()" (click)="goTo(1)">
              Nazad
            </button>
            <button type="submit" class="btn-primary flex-1" [disabled]="submitting()">
              {{ submitting() ? 'Otvaranje…' : 'Otvori restoran' }}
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
  protected readonly restaurant = inject(NonNullableFormBuilder).group({
    name: ['', [...REQUIRED_TEXT, Validators.maxLength(80)]],
    city: ['', [...REQUIRED_TEXT, Validators.maxLength(60)]],
    address: ['', [...REQUIRED_TEXT, Validators.maxLength(120)]],
    description: '',
    openingTime: ['09:00', Validators.required],
    closingTime: ['23:00', Validators.required],
    defaultReservationDurationMinutes: 120,
    lastSeatingTime: '',
    imageUrl: ['', [Validators.pattern(/^\s*(https:\/\/\S+)?\s*$/), Validators.maxLength(500)]],
  });
  protected readonly durations = [60, 90, 120, 150, 180, 240];
  protected readonly step = signal<1 | 2>(1);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected previewUrl(): string | null {
    const { value, valid } = this.restaurant.controls.imageUrl;
    return (valid && value.trim()) || null;
  }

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
      this.error.set(
        this.restaurant.controls.imageUrl.invalid
          ? 'Link slike mora da počinje sa https://'
          : 'Upiši naziv, grad, adresu i radno vreme.',
      );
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
