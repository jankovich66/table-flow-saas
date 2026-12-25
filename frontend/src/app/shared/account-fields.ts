import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

export type AccountForm = FormGroup<{
  name: FormControl<string>;
  email: FormControl<string>;
  password: FormControl<string>;
}>;

/** Ista ograničenja kao NewAccountDto na serveru. */
export function createAccountForm(): AccountForm {
  return inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
  });
}

/** Prikazuje sve greške i kada polja nisu ni dotaknuta. */
export function isComplete(form: AccountForm): boolean {
  form.markAllAsTouched();
  form.markAllAsDirty();
  return form.valid;
}

/** Ime, email i nova lozinka, sa porukama posle unosa ili pokušaja slanja. */
@Component({
  selector: 'app-account-fields',
  imports: [ReactiveFormsModule],
  template: `
    <div [formGroup]="form()" class="space-y-5">
      <div>
        <label for="account-name" class="field-label">Ime i prezime</label>
        <input
          id="account-name"
          class="field"
          [autocomplete]="own() ? 'name' : 'off'"
          formControlName="name"
          aria-describedby="account-name-error"
        />
        <p id="account-name-error" class="mt-1 text-sm text-rose-300">
          @if (invalid('name')) {
            Upiši ime i prezime.
          }
        </p>
      </div>
      <div>
        <label for="account-email" class="field-label">Email</label>
        <input
          id="account-email"
          type="email"
          class="field"
          [autocomplete]="own() ? 'email' : 'off'"
          formControlName="email"
          aria-describedby="account-email-error"
        />
        <p id="account-email-error" class="mt-1 text-sm text-rose-300">
          @if (invalid('email')) {
            Upiši ispravnu email adresu.
          }
        </p>
      </div>
      <div>
        <label for="account-password" class="field-label">Lozinka</label>
        <input
          id="account-password"
          type="password"
          class="field"
          autocomplete="new-password"
          formControlName="password"
          aria-describedby="account-password-error"
        />
        <p
          id="account-password-error"
          class="mt-1 text-sm"
          [class]="invalid('password') ? 'text-rose-300' : 'text-slate-400'"
        >
          Najmanje 8 znakova.
        </p>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Default,
})
export class AccountFields {
  readonly form = input.required<AccountForm>();
  /** Korisnik unosi svoj nalog, pa pregledač sme da ponudi njegove podatke. */
  readonly own = input(false);

  protected invalid(name: 'name' | 'email' | 'password'): boolean {
    const control = this.form().controls[name];
    return control.invalid && control.touched && control.dirty;
  }
}
