import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { StaffApi } from '../../core/api/staff.api';
import { AuthStore } from '../../core/auth/auth.store';
import { StaffMember } from '../../core/models/api.models';
import { AccountFields, createAccountForm, isComplete } from '../../shared/account-fields';
import { Notice } from '../../shared/notice';

@Component({
  selector: 'app-team-page',
  imports: [AccountFields, Notice],
  template: `
    <main class="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Tim</h1>
      <p class="mt-1 text-slate-400">{{ restaurantName() }}</p>

      @if (error(); as message) {
        <app-notice
          class="mt-5 block"
          [message]="message"
          [actionLabel]="members() ? 'U redu' : 'Pokušaj ponovo'"
          (action)="members() ? error.set(null) : load()"
        />
      }

      <div class="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Članovi tima">
          <p role="status" class="min-h-6 font-semibold text-white">{{ message() }}</p>
          @if (members(); as list) {
            <ul class="divide-y divide-slate-800">
              @for (member of list; track member.id) {
                <li class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
                  <div class="min-w-0">
                    <p class="truncate font-semibold text-white">
                      {{ member.name }}
                      @if (member.id === ownId()) {
                        <span class="font-normal text-slate-400">(ti)</span>
                      }
                    </p>
                    <p class="truncate text-slate-400">{{ member.email }}</p>
                    <p
                      class="text-sm"
                      [class]="member.deactivatedAt ? 'text-amber-300' : 'text-slate-300'"
                    >
                      {{ member.role === 'ADMIN' ? 'Administrator' : 'Konobar'
                      }}{{
                        member.deactivatedAt
                          ? ', deaktiviran'
                          : member.hasPin
                            ? ', ima PIN'
                            : ', bez PIN-a'
                      }}
                    </p>
                  </div>
                  @if (pinFor() === member.id) {
                    <form
                      class="flex w-full flex-wrap items-end gap-3"
                      novalidate
                      (submit)="savePin($event, member, pin.value)"
                    >
                      <div>
                        <label for="pin" class="field-label">Nov PIN (4 cifre)</label>
                        <input
                          #pin
                          id="pin"
                          class="field w-36 text-center text-lg font-bold tracking-[0.4em] tabular-nums"
                          inputmode="numeric"
                          autocomplete="off"
                          maxlength="4"
                          aria-describedby="pin-hint"
                        />
                      </div>
                      <button type="submit" class="btn-primary" [disabled]="busy()">Sačuvaj</button>
                      @if (member.hasPin) {
                        <button
                          type="button"
                          class="h-11 rounded-lg px-3 font-semibold text-rose-200 transition-colors hover:bg-rose-950 disabled:opacity-50"
                          [disabled]="busy()"
                          (click)="setPin(member, null)"
                        >
                          Ukloni PIN
                        </button>
                      }
                      <button
                        type="button"
                        class="btn-secondary"
                        [disabled]="busy()"
                        (click)="pinFor.set(null)"
                      >
                        Nazad
                      </button>
                      <p
                        id="pin-hint"
                        class="w-full text-sm"
                        [class]="pinInvalid() ? 'text-rose-300' : 'text-slate-400'"
                      >
                        {{
                          pinInvalid()
                            ? 'PIN mora imati tačno 4 cifre.'
                            : 'Reci ga radniku lično. Posle čuvanja se više ne prikazuje.'
                        }}
                      </p>
                    </form>
                  } @else {
                    <div class="flex flex-wrap items-center gap-3">
                      @if (
                        !member.deactivatedAt &&
                        removing() !== member.id &&
                        (member.role === 'STAFF' || member.id === ownId())
                      ) {
                        <button
                          type="button"
                          class="btn-secondary"
                          [disabled]="busy()"
                          [attr.aria-label]="
                            (member.hasPin ? 'Promeni PIN: ' : 'Postavi PIN: ') + member.name
                          "
                          (click)="editPin(member)"
                        >
                          {{ member.hasPin ? 'Promeni PIN' : 'Postavi PIN' }}
                        </button>
                      }
                      @if (member.role === 'STAFF') {
                        @if (removing() === member.id) {
                          <div role="alert" class="flex flex-wrap items-center gap-3">
                            <span class="text-slate-200">Trajno obrisati nalog?</span>
                            <button
                              type="button"
                              class="inline-flex h-11 items-center rounded-lg bg-rose-600 px-4 font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
                              [disabled]="busy()"
                              (click)="remove(member)"
                            >
                              Da, obriši
                            </button>
                            <button
                              type="button"
                              class="btn-secondary"
                              [disabled]="busy()"
                              (click)="removing.set(null)"
                            >
                              Ne
                            </button>
                          </div>
                        } @else {
                          <div class="flex gap-3">
                            <button
                              type="button"
                              class="btn-secondary"
                              [disabled]="busy()"
                              [attr.aria-label]="
                                (member.deactivatedAt ? 'Aktiviraj: ' : 'Deaktiviraj: ') +
                                member.name
                              "
                              (click)="toggle(member)"
                            >
                              {{ member.deactivatedAt ? 'Aktiviraj' : 'Deaktiviraj' }}
                            </button>
                            <button
                              type="button"
                              class="h-11 rounded-lg px-3 font-semibold text-rose-200 transition-colors hover:bg-rose-950 disabled:opacity-50"
                              [disabled]="busy()"
                              [attr.aria-label]="'Obriši: ' + member.name"
                              (click)="removing.set(member.id)"
                            >
                              Obriši
                            </button>
                          </div>
                        }
                      }
                    </div>
                  }
                </li>
              }
            </ul>
            @if (list.length === 1) {
              <p class="text-slate-400">
                Još nemaš konobare. Dodaj prvog da bi mogao da koristi konobar panel.
              </p>
            }
          } @else if (!error()) {
            <div class="h-40 animate-pulse rounded-2xl bg-slate-900"></div>
          }
        </section>

        <section aria-labelledby="add-title">
          <h2 id="add-title" class="text-lg font-bold text-white">Dodaj konobara</h2>
          <form (submit)="add($event)" class="mt-4" novalidate>
            <app-account-fields [form]="form" />
            <p class="mt-4 text-sm text-slate-400">
              Podatke za prijavu prosledi konobaru lično. Aplikacija ne šalje email.
            </p>
            <button type="submit" class="btn-primary mt-5 w-full" [disabled]="busy()">
              Dodaj konobara
            </button>
          </form>
        </section>
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamPage {
  private readonly api = inject(StaffApi);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly restaurantName = computed(() => this.auth.user()?.restaurant.name ?? '');
  protected readonly ownId = computed(() => this.auth.user()?.id);
  protected readonly form = createAccountForm();
  protected readonly members = signal<StaffMember[] | null>(null);
  protected readonly removing = signal<string | null>(null);
  protected readonly pinFor = signal<string | null>(null);
  protected readonly pinInvalid = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly message = signal('');

  constructor() {
    this.load();
  }

  protected load(): void {
    this.run(this.api.list(), (members) => this.members.set(members));
  }

  protected add(event: Event): void {
    event.preventDefault();
    if (!isComplete(this.form)) return;
    this.run(this.api.create(this.form.getRawValue()), (member) => {
      this.members.update((list) => [...(list ?? []), member]);
      this.form.reset();
      this.message.set(`${member.name} sada može da se prijavi.`);
    });
  }

  protected toggle(member: StaffMember): void {
    this.run(this.api.setActive(member.id, !!member.deactivatedAt), (updated) => {
      this.members.update((list) => list?.map((m) => (m.id === updated.id ? updated : m)) ?? null);
      this.message.set(
        updated.deactivatedAt
          ? `${updated.name} više nema pristup.`
          : `${updated.name} ponovo ima pristup.`,
      );
    });
  }

  protected editPin({ id }: StaffMember): void {
    this.removing.set(null);
    this.pinInvalid.set(false);
    this.pinFor.set(id);
  }

  protected savePin(event: Event, member: StaffMember, pin: string): void {
    event.preventDefault();
    this.pinInvalid.set(!/^\d{4}$/.test(pin));
    if (!this.pinInvalid()) this.setPin(member, pin);
  }

  protected setPin(member: StaffMember, pin: string | null): void {
    this.run(this.api.setPin(member.id, pin), (updated) => {
      this.pinFor.set(null);
      this.members.update((list) => list?.map((m) => (m.id === updated.id ? updated : m)) ?? null);
      this.message.set(
        updated.hasPin
          ? `${updated.name} sada može PIN-om da preuzme kasu.`
          : `PIN je uklonjen: ${updated.name}.`,
      );
    });
  }

  protected remove(member: StaffMember): void {
    this.run(this.api.remove(member.id), () => {
      this.removing.set(null);
      this.members.update((list) => list?.filter((m) => m.id !== member.id) ?? null);
      this.message.set(`Nalog je obrisan: ${member.name}.`);
    });
  }

  private run<T>(action: Observable<T>, done: (result: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.message.set('');
    action.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
