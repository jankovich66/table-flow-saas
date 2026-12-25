import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmRequest } from '../../core/models/api.models';

/** Isti obrazac kao na serveru. */
const PHONE_PATTERN = /^\s*\+?[0-9][0-9 ()/-]{5,19}\s*$/;

@Component({
  selector: 'app-booking-form',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-5" novalidate>
      <div>
        <label for="guest-count" class="field-label">Broj osoba</label>
        <select id="guest-count" class="field" formControlName="guestCount">
          @for (count of counts(); track count) {
            <option [ngValue]="count">{{ count }}</option>
          }
        </select>
        <p class="mt-1.5 text-sm text-slate-400">Ovaj sto prima najviše {{ capacity() }}.</p>
      </div>
      <div>
        <label for="guest-name" class="field-label">Ime i prezime</label>
        <input
          id="guest-name"
          class="field"
          autocomplete="name"
          maxlength="100"
          formControlName="guestName"
          [attr.aria-invalid]="invalid('guestName')"
          aria-describedby="guest-name-error"
        />
        <p id="guest-name-error" class="mt-1.5 text-sm text-rose-300">
          @if (invalid('guestName')) {
            Upiši ime na koje glasi rezervacija.
          }
        </p>
      </div>
      <div>
        <label for="guest-phone" class="field-label">Telefon</label>
        <input
          id="guest-phone"
          type="tel"
          class="field"
          autocomplete="tel"
          placeholder="+381 60 123 4567"
          formControlName="guestPhone"
          [attr.aria-invalid]="invalid('guestPhone')"
          aria-describedby="guest-phone-error"
        />
        <p id="guest-phone-error" class="mt-1.5 text-sm text-rose-300">
          @if (invalid('guestPhone')) {
            Upiši ispravan broj telefona, npr. +381 60 123 4567.
          }
        </p>
      </div>
      @if (error(); as message) {
        <p role="alert" class="text-rose-300">{{ message }}</p>
      }
      <div class="flex flex-col gap-3">
        <button type="submit" class="btn-primary" [disabled]="submitting()">
          {{ submitting() ? 'Potvrđivanje…' : 'Potvrdi rezervaciju' }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          [disabled]="submitting()"
          (click)="cancelled.emit()"
        >
          Otkaži i oslobodi sto
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingForm implements OnInit {
  readonly capacity = input.required<number>();
  readonly guestCount = input.required<number>();
  readonly submitting = input.required<boolean>();
  readonly error = input.required<string | null>();
  readonly confirmed = output<ConfirmRequest>();
  readonly cancelled = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    guestCount: 1,
    guestName: ['', [Validators.required, Validators.pattern(/\S/)]],
    guestPhone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });
  protected readonly counts = computed(() =>
    Array.from({ length: this.capacity() }, (_, i) => i + 1),
  );

  ngOnInit(): void {
    this.form.controls.guestCount.setValue(this.guestCount());
  }

  protected invalid(name: 'guestName' | 'guestPhone'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const { guestCount, guestName, guestPhone } = this.form.getRawValue();
    this.confirmed.emit({
      guestCount,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
    });
  }
}
