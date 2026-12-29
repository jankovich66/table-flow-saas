import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { StaffReservation } from '../../core/models/api.models';
import { ClockService } from '../../core/time/clock.service';
import { formatCountdown, formatTime } from '../../core/time/slot';
import {
  CURRENT_WINDOW_MINUTES,
  extensionBlockedBy,
  guestLabel,
  isSeated,
  statusText,
} from './reservation-view';

const EXTENSIONS = [30, 60] as const;

interface Question {
  text: string;
  confirm: string;
  action: 'cancel' | 'no-show';
}

@Component({
  selector: 'app-reservation-actions',
  template: `
    @let r = reservation();
    <dl class="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
      <dt class="text-slate-400">Gost</dt>
      <dd class="font-semibold break-words text-white">{{ guest() }}</dd>
      <dt class="text-slate-400">Vreme</dt>
      <dd class="text-white tabular-nums">{{ time(r.startTime) }}–{{ time(r.endTime) }}</dd>
      <dt class="text-slate-400">Broj osoba</dt>
      <dd class="text-white">{{ r.guestCount }}</dd>
      @if (r.guestPhone) {
        <dt class="text-slate-400">Telefon</dt>
        <dd>
          <a [href]="'tel:' + r.guestPhone" class="text-white underline underline-offset-4">{{
            r.guestPhone
          }}</a>
        </dd>
      }
      <dt class="text-slate-400">Status</dt>
      <dd class="text-white">{{ statusText(r) }}</dd>
      @if (r.status === 'HELD') {
        <dt class="text-slate-400">Ističe za</dt>
        <dd class="text-amber-200 tabular-nums">{{ countdown() }}</dd>
      }
    </dl>

    <div class="mt-8 grid gap-3">
      @if (r.status === 'HELD') {
        <button
          type="button"
          class="btn-secondary h-14"
          [disabled]="busy()"
          (click)="cancelled.emit()"
        >
          Oslobodi zaključan sto
        </button>
      } @else if (confirming(); as question) {
        <p role="alert" class="text-slate-200">{{ question.text }}</p>
        <button
          type="button"
          class="inline-flex h-14 items-center justify-center rounded-lg bg-rose-600 px-5 font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
          [disabled]="busy()"
          (click)="answer(question)"
        >
          {{ question.confirm }}
        </button>
        <button
          type="button"
          class="btn-secondary h-14"
          [disabled]="busy()"
          (click)="confirming.set(null)"
        >
          Ne, zadrži
        </button>
      } @else if (r.status === 'CONFIRMED') {
        @if (canCheckIn()) {
          <button
            type="button"
            class="btn-primary h-14"
            [disabled]="busy()"
            (click)="arrived.emit()"
          >
            Gost stigao (Check-in)
          </button>
        }
        @if (started()) {
          <button
            type="button"
            class="btn-secondary h-14"
            [disabled]="busy()"
            (click)="confirming.set(noShowQuestion)"
          >
            Nije se pojavio (No-Show)
          </button>
        }
        <button
          type="button"
          class="btn-secondary h-14"
          [disabled]="busy()"
          (click)="confirming.set(cancelQuestion)"
        >
          Otkaži
        </button>
      } @else if (r.status === 'NO_SHOW' && canCheckIn()) {
        <p class="text-slate-300">
          Rok za dolazak je istekao. Ako je sto još slobodan, gost može da sedne.
        </p>
        <button type="button" class="btn-primary h-14" [disabled]="busy()" (click)="arrived.emit()">
          Gost je ipak stigao
        </button>
      } @else if (seated()) {
        <button
          type="button"
          class="btn-primary h-14"
          [disabled]="busy()"
          (click)="finished.emit()"
        >
          Oslobodi sto (Završeno)
        </button>
        <div role="group" aria-label="Produži boravak" class="grid grid-cols-2 gap-3">
          @for (option of extensions(); track option.minutes) {
            <button
              type="button"
              class="btn-secondary h-14"
              [disabled]="busy() || option.blocked"
              (click)="extended.emit(option.minutes)"
            >
              +{{ option.minutes }} min
            </button>
          }
        </div>
        @if (extensionNote(); as note) {
          <p class="text-sm text-slate-300">{{ note }}</p>
        }
        @if (r.status === 'WALK_IN') {
          <button
            type="button"
            class="btn-secondary h-14"
            [disabled]="busy()"
            (click)="confirming.set(cancelQuestion)"
          >
            Otkaži
          </button>
        }
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationActions {
  private readonly clock = inject(ClockService);

  readonly reservation = input.required<StaffReservation>();
  readonly busy = input.required<boolean>();
  /** Sledeća rezervacija istog stola. */
  readonly following = input.required<StaffReservation | null>();
  /** Kraj smene u kojoj je gost došao; null ako restoran radi non-stop. */
  readonly closesAt = input.required<string | null>();
  readonly arrived = output<void>();
  readonly missed = output<void>();
  readonly extended = output<30 | 60>();
  readonly finished = output<void>();
  readonly cancelled = output<void>();

  protected readonly noShowQuestion: Question = {
    text: 'Sto se odmah oslobađa. Ako gost ipak stigne, možeš da ga primiš dok je sto slobodan. Gost se nije pojavio?',
    confirm: 'Da, nije se pojavio',
    action: 'no-show',
  };
  protected readonly cancelQuestion: Question = {
    text: 'Otkazana rezervacija ne može da se vrati. Otkazati?',
    confirm: 'Da, otkaži rezervaciju',
    action: 'cancel',
  };

  /** Druga rezervacija ili nov status poništavaju započetu potvrdu. */
  private readonly subject = computed(
    () => `${this.reservation().id} ${this.reservation().status}`,
  );
  protected readonly confirming = linkedSignal<string, Question | null>({
    source: this.subject,
    computation: () => null,
  });
  protected readonly guest = computed(() => guestLabel(this.reservation()));
  protected readonly seated = computed(() => isSeated(this.reservation()));
  protected readonly started = computed(
    () => Date.parse(this.reservation().startTime) <= this.clock.now(),
  );
  protected readonly canCheckIn = computed(() => {
    const { startTime, endTime } = this.reservation();
    const now = this.clock.now();
    return (
      Date.parse(startTime) <= now + CURRENT_WINDOW_MINUTES * 60_000 && Date.parse(endTime) > now
    );
  });
  protected readonly extensions = computed(() =>
    EXTENSIONS.map((minutes) => ({
      minutes,
      blocked: extensionBlockedBy(
        this.reservation(),
        this.following(),
        this.closesAt(),
        minutes,
        this.clock.now(),
      ),
    })),
  );
  protected readonly extensionNote = computed(() => {
    const reasons = this.extensions().map((option) => option.blocked);
    const following = this.following();
    if (reasons.includes('reservation') && following) {
      return `Sledeća rezervacija počinje u ${formatTime(following.startTime)}.`;
    }
    const closesAt = this.closesAt();
    if (reasons.includes('closing') && closesAt) {
      return `Lokal se zatvara u ${formatTime(closesAt)}.`;
    }
    return reasons.includes('limit') ? 'Boravak može da traje najviše 8 sati.' : null;
  });
  protected readonly countdown = computed(() =>
    formatCountdown(Date.parse(this.reservation().expiresAt ?? '') - this.clock.now()),
  );
  protected readonly statusText = statusText;
  protected readonly time = formatTime;

  protected answer({ action }: Question): void {
    if (action === 'cancel') this.cancelled.emit();
    else this.missed.emit();
  }
}
