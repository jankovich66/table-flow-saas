import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { BookingMode, Restaurant, VenueType } from '../core/models/api.models';
import { RestaurantImage } from './restaurant-image';

const REQUIRED_TEXT = [Validators.required, Validators.pattern(/\S/)];
const DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240];

interface Suggestion {
  bookingMode: BookingMode;
  defaultReservationDurationMinutes: number;
}

const SUGGESTED: Record<VenueType, Suggestion> = {
  RESTAURANT: { bookingMode: 'RESERVATIONS_AND_LIVE', defaultReservationDurationMinutes: 120 },
  CAFE: { bookingMode: 'LIVE_ONLY', defaultReservationDurationMinutes: 60 },
};

export type VenueForm = ReturnType<typeof createVenueForm>;

/** Prazan obrazac za nov lokal, ili popunjen sačuvanim podešavanjima. */
export function createVenueForm(saved?: Restaurant) {
  const control = <T>(value: T, validators = [Validators.required]) =>
    new FormControl(value, { nonNullable: true, validators });
  const venueType: VenueType = saved?.venueType ?? 'RESTAURANT';
  const suggested = SUGGESTED[venueType];
  return new FormGroup({
    venueType: control<VenueType>(venueType),
    bookingMode: control<BookingMode>(saved?.bookingMode ?? suggested.bookingMode),
    name: control(saved?.name ?? '', [...REQUIRED_TEXT, Validators.maxLength(80)]),
    city: control(saved?.city ?? '', [...REQUIRED_TEXT, Validators.maxLength(60)]),
    address: control(saved?.address ?? '', [...REQUIRED_TEXT, Validators.maxLength(120)]),
    description: control(saved?.description ?? '', []),
    openingTime: control(saved?.openingTime ?? '09:00'),
    closingTime: control(saved?.closingTime ?? '23:00'),
    defaultReservationDurationMinutes: control(
      saved?.defaultReservationDurationMinutes ?? suggested.defaultReservationDurationMinutes,
    ),
    lastSeatingTime: control(saved?.lastSeatingTime ?? '', []),
    imageUrl: control(saved?.imageUrl ?? '', [
      Validators.pattern(/^\s*(https:\/\/\S+)?\s*$/),
      Validators.maxLength(500),
    ]),
  });
}

/**
 * Predlaže režim i trajanje za izabranu vrstu lokala. Ono što je vlasnik sam
 * izabrao se ne menja, a povratak na početnu vrstu vraća početne vrednosti.
 */
export function suggestForType({ controls }: VenueForm): void {
  const { venueType, bookingMode, defaultReservationDurationMinutes: duration } = controls;
  const isInitial = venueType.value === venueType.defaultValue;
  const suggested = SUGGESTED[venueType.value];
  if (bookingMode.pristine) {
    bookingMode.setValue(isInitial ? bookingMode.defaultValue : suggested.bookingMode);
  }
  if (duration.pristine) {
    duration.setValue(
      isInitial ? duration.defaultValue : suggested.defaultReservationDurationMinutes,
    );
  }
}

export function venueFormError(form: VenueForm): string {
  return form.controls.imageUrl.invalid
    ? 'Link slike mora da počinje sa https://'
    : 'Upiši naziv, grad, adresu i radno vreme.';
}

/** Podaci lokala, isti pri registraciji i u podešavanjima. */
@Component({
  selector: 'app-venue-fields',
  imports: [ReactiveFormsModule, RestaurantImage],
  template: `
    <div [formGroup]="form()" class="space-y-5">
      <fieldset>
        <legend class="field-label">Vrsta lokala</legend>
        <div class="grid grid-cols-2 gap-3">
          @for (type of types; track type.value) {
            <label class="choice">
              <input
                type="radio"
                class="size-4 shrink-0 accent-emerald-400"
                formControlName="venueType"
                [value]="type.value"
                (change)="suggest()"
              />
              <span class="font-semibold text-white">{{ type.label }}</span>
            </label>
          }
        </div>
      </fieldset>
      <fieldset>
        <legend class="field-label">Kako gosti dolaze do stola</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          @for (mode of modes; track mode.value) {
            <label class="choice items-start">
              <input
                type="radio"
                class="mt-1 size-4 shrink-0 accent-emerald-400"
                formControlName="bookingMode"
                [value]="mode.value"
              />
              <span>
                <span class="block font-semibold text-white">{{ mode.label }}</span>
                <span class="block text-sm text-slate-400">{{ mode.hint }}</span>
              </span>
            </label>
          }
        </div>
      </fieldset>
      <div>
        <label for="restaurant-name" class="field-label">Naziv lokala</label>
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
          <label for="duration" class="field-label">{{
            form().controls.bookingMode.value === 'LIVE_ONLY'
              ? 'Trajanje sedenja'
              : 'Trajanje rezervacije'
          }}</label>
          <select id="duration" class="field" formControlName="defaultReservationDurationMinutes">
            @for (minutes of durations(); track minutes) {
              <option [ngValue]="minutes">{{ minutes }} minuta</option>
            }
          </select>
        </div>
        <div>
          <label for="last-seating" class="field-label">Poslednji prijem (nije obavezan)</label>
          <input id="last-seating" type="time" class="field" formControlName="lastSeatingTime" />
        </div>
      </div>
      <p class="text-sm text-slate-400">
        Zatvaranje može biti i posle ponoći. Isto vreme otvaranja i zatvaranja znači rad non-stop.
      </p>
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
          [name]="form().controls.name.value || 'Lokal'"
          [imageUrl]="previewUrl()"
        />
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VenueFields {
  readonly form = input.required<VenueForm>();

  protected readonly types: { value: VenueType; label: string }[] = [
    { value: 'RESTAURANT', label: 'Restoran' },
    { value: 'CAFE', label: 'Kafić ili pab' },
  ];
  protected readonly modes: { value: BookingMode; label: string; hint: string }[] = [
    {
      value: 'RESERVATIONS_AND_LIVE',
      label: 'Rezervacije',
      hint: 'Gosti biraju termin i sto unapred.',
    },
    {
      value: 'LIVE_ONLY',
      label: 'Samo uživo',
      hint: 'Gosti vide slobodne stolove i dolaze bez rezervacije.',
    },
  ];
  /** I ranije sačuvano trajanje koje nije među ponuđenim. */
  protected readonly durations = computed(() => {
    const saved = this.form().controls.defaultReservationDurationMinutes.defaultValue;
    return [...new Set([...DURATIONS, saved])].sort((a, b) => a - b);
  });

  protected suggest(): void {
    suggestForType(this.form());
  }

  protected previewUrl(): string | null {
    const { value, valid } = this.form().controls.imageUrl;
    return (valid && value.trim()) || null;
  }
}
