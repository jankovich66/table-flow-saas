import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Observable } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { ClockService } from '../../core/time/clock.service';
import { formatTime, toSelection } from '../../core/time/slot';

/** Isto kao na serveru: posle ovoga gosti vide da podatak možda kasni. */
const SILENCE_MS = 3 * 60_000;

/** Ključ kojim se program pored postojeće kase prijavljuje. */
@Component({
  selector: 'app-external-pos-key',
  template: `
    <h3 class="font-bold text-white">Ključ za povezivanje</h3>
    <p role="status" class="mt-1 flex items-center gap-2" [class]="status().text">
      <span class="size-2 rounded-full" [class]="status().dot" aria-hidden="true"></span>
      {{ status().label }}
    </p>

    @if (key(); as value) {
      <div class="mt-4">
        <label for="pos-key" class="field-label">Nov ključ</label>
        <input
          #field
          id="pos-key"
          class="field font-mono text-sm"
          readonly
          [value]="value"
          (focus)="field.select()"
          aria-describedby="pos-key-help"
        />
        <p id="pos-key-help" class="mt-2 text-sm text-amber-200">
          Prikazuje se samo sada. Upiši ga u program Most na računaru kase i nemoj ga slati drugima.
        </p>
        <button type="button" class="btn-primary mt-3" (click)="copy(field)">
          {{ copied() ? 'Ključ je kopiran' : 'Kopiraj ključ' }}
        </button>
        @if (copyFailed()) {
          <p role="alert" class="mt-2 text-sm text-amber-200">
            Pregledač nije dozvolio kopiranje. Ključ je označen, pa ga kopiraj ručno.
          </p>
        }
      </div>
    }

    @if (asking(); as question) {
      <div role="alert" class="mt-4 rounded-lg bg-slate-900 p-4">
        <p class="text-slate-200">
          {{
            question === 'replace'
              ? 'Stari ključ odmah prestaje da važi. Program Most neće raditi dok u njega ne upišeš nov.'
              : 'Kasa više neće moći da javlja stolove, a oni koje sada drži se oslobađaju.'
          }}
        </p>
        <div class="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            class="inline-flex h-11 items-center rounded-lg bg-rose-600 px-4 font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
            [disabled]="busy()"
            (click)="question === 'replace' ? create() : revoke()"
          >
            {{ question === 'replace' ? 'Napravi nov ključ' : 'Poništi ključ' }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            [disabled]="busy()"
            (click)="asking.set(null)"
          >
            Nazad
          </button>
        </div>
      </div>
    } @else if (!key()) {
      <div class="mt-4 flex flex-wrap gap-3">
        @if (active()) {
          <button type="button" class="btn-secondary" (click)="asking.set('replace')">
            Napravi nov ključ
          </button>
          <button
            type="button"
            class="h-11 rounded-lg px-3 font-semibold text-rose-200 transition-colors hover:bg-rose-950"
            (click)="asking.set('revoke')"
          >
            Poništi ključ
          </button>
        } @else {
          <button type="button" class="btn-primary" [disabled]="busy()" (click)="create()">
            Napravi ključ
          </button>
        }
      </div>
    }
    @if (error(); as message) {
      <p role="alert" class="mt-3 text-rose-300">{{ message }}</p>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExternalPosKey {
  private readonly api = inject(VenueSettingsApi);
  private readonly clock = inject(ClockService);

  readonly active = input.required<boolean>();
  readonly lastSyncAt = input.required<string | null>();
  /** Ključ je napravljen (true) ili poništen (false). */
  readonly changed = output<boolean>();

  protected readonly key = signal<string | null>(null);
  protected readonly asking = signal<'replace' | 'revoke' | null>(null);
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly status = computed(() => {
    const warning = { text: 'text-amber-200', dot: 'bg-amber-400' };
    if (!this.active()) {
      return { text: 'text-slate-400', dot: 'bg-slate-500', label: 'Kasa nije povezana' };
    }
    const last = this.lastSyncAt();
    if (!last) return { ...warning, label: 'Ključ postoji, a kasa se još nije javila' };
    const now = this.clock.now();
    const today = toSelection(last).date === toSelection(new Date(now)).date;
    const [year, month, day] = toSelection(last).date.split('-').map(Number);
    const when = today
      ? `u ${formatTime(last)}`
      : `${day}. ${month}. ${year}. u ${formatTime(last)}`;
    return now - Date.parse(last) > SILENCE_MS
      ? { ...warning, label: `Kasa se poslednji put javila ${when}` }
      : {
          text: 'text-emerald-300',
          dot: 'bg-emerald-400',
          label: `Kasa je povezana, javila se ${when}`,
        };
  });

  protected create(): void {
    this.run(this.api.createPosKey(), ({ key }) => {
      this.copied.set(false);
      this.key.set(key);
      this.changed.emit(true);
    });
  }

  protected revoke(): void {
    this.run(this.api.revokePosKey(), () => {
      this.key.set(null);
      this.changed.emit(false);
    });
  }

  protected async copy(field: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(field.value);
      this.copied.set(true);
      this.copyFailed.set(false);
    } catch {
      field.select();
      this.copyFailed.set(true);
    }
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    request.subscribe({
      next: (result) => {
        this.busy.set(false);
        this.asking.set(null);
        done(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
