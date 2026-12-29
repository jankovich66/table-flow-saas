import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api/api-error';
import { TableQrApi } from '../../core/api/table-qr.api';
import { ScannedTable, TableCheckIn } from '../../core/models/api.models';
import { formatCode, parseCode } from '../../core/reservation-code';
import { savedCodeFor } from '../../core/saved-codes';
import { formatTime } from '../../core/time/slot';
import { Notice } from '../../shared/notice';

/** Gost je skenirao QR kod na stolu i kodom potvrđuje da je stigao. */
@Component({
  selector: 'app-table-check-in-page',
  imports: [Notice, RouterLink],
  template: `
    <main class="mx-auto max-w-md px-4 py-8 sm:py-12">
      @if (table(); as t) {
        <p class="text-slate-400">{{ t.restaurantName }}, {{ t.zoneName }}</p>
        <h1 class="text-4xl font-extrabold tracking-tight text-white">Sto {{ t.tableNumber }}</h1>
        @if (arrived(); as visit) {
          <section role="status" class="mt-6 rounded-2xl bg-emerald-950 p-5 text-emerald-100">
            <h2 class="text-2xl font-bold text-white">Dolazak je potvrđen</h2>
            <p class="mt-2">
              Sto je tvoj do {{ time(visit.endTime) }}. Konobar zna da si tu i uskoro stiže.
            </p>
          </section>
        } @else if (!t.enabled) {
          <p class="mt-6 text-lg text-slate-200">
            Ovaj lokal ne koristi potvrdu preko telefona. Reci konobaru kod svoje rezervacije.
          </p>
        } @else {
          <form class="mt-6" (submit)="confirm($event, field.value)">
            <label for="code" class="field-label text-base">Kod tvoje rezervacije</label>
            <input
              #field
              id="code"
              class="field h-16 text-center text-3xl font-extrabold tracking-[0.3em] tabular-nums"
              inputmode="numeric"
              autocomplete="off"
              maxlength="5"
              placeholder="00 00"
              [value]="prefilled"
              [attr.aria-invalid]="!!error()"
              aria-describedby="code-help"
              (input)="error.set(null)"
            />
            <p id="code-help" class="mt-2 text-sm text-slate-400">
              Četiri cifre koje piše uz potvrdu rezervacije.
            </p>
            @if (error(); as message) {
              <p role="alert" class="mt-3 text-rose-300">{{ message }}</p>
            }
            <button type="submit" class="btn-primary mt-5 h-14 w-full text-lg" [disabled]="busy()">
              {{ busy() ? 'Potvrđivanje…' : 'Stigao sam' }}
            </button>
          </form>
          <p class="mt-6 text-slate-400">
            Nemaš rezervaciju ili kod? Obrati se konobaru, on može da te nađe i po imenu.
          </p>
        }
        <a
          [routerLink]="['/restaurants', t.restaurantSlug]"
          class="mt-6 inline-block py-2 font-semibold text-slate-200 underline underline-offset-4 hover:text-white"
          >Pogledaj plan sale</a
        >
      } @else if (error(); as message) {
        <h1 class="text-2xl font-extrabold text-white">Potvrda dolaska</h1>
        <app-notice
          class="mt-5"
          [message]="message"
          actionLabel="Pokušaj ponovo"
          (action)="load()"
        />
      } @else {
        <div
          class="h-64 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje stola"
        ></div>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableCheckInPage {
  private readonly api = inject(TableQrApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  protected readonly time = formatTime;
  protected readonly table = signal<ScannedTable | null>(null);
  protected readonly arrived = signal<TableCheckIn | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Sa telefona sa kog je rezervisano gost samo potvrđuje. */
  protected prefilled = '';

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    this.destroyRef.onDestroy(() => meta.removeTag('name="robots"'));
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api
      .scan(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (table) => {
          const code = savedCodeFor(table.restaurantSlug);
          this.prefilled = code ? formatCode(code) : '';
          this.table.set(table);
        },
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }

  protected confirm(event: Event, text: string): void {
    event.preventDefault();
    if (this.busy()) return;
    const code = parseCode(text);
    if (!code) {
      this.error.set('Kod ima četiri cifre.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.checkIn(this.token, code).subscribe({
      next: (visit) => {
        this.busy.set(false);
        this.arrived.set(visit);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
