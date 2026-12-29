import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { TableQrApi } from '../../core/api/table-qr.api';
import { VenueSettingsApi } from '../../core/api/venue-settings.api';
import { AuthStore } from '../../core/auth/auth.store';
import { TableQr } from '../../core/models/api.models';
import { Notice } from '../../shared/notice';
import { printSheet } from '../../shared/print-sheet';
import { qrPath } from './qr-path';

interface ZoneTables {
  name: string;
  tables: TableQr[];
  all: boolean;
}

/** QR nalepnice za stolove: izbor, štampa i zamena koda. */
@Component({
  selector: 'app-table-qr-page',
  imports: [Notice, RouterLink],
  template: `
    <main class="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <a
        routerLink="/admin/settings"
        class="text-slate-400 underline underline-offset-4 hover:text-white"
        >Podešavanja</a
      >
      <h1 class="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        QR nalepnice za stolove
      </h1>
      <p class="mt-1 max-w-prose text-slate-400">
        Gost skenira nalepnicu na svom stolu i kodom rezervacije potvrđuje da je stigao. Kodovi vode
        na {{ origin }}, pa ih štampaj tek kada je to konačna adresa sajta.
      </p>

      @if (error(); as message) {
        <app-notice
          class="mt-5"
          [message]="message"
          [actionLabel]="tables() ? 'U redu' : 'Pokušaj ponovo'"
          (action)="tables() ? error.set(null) : load()"
        />
      }
      @if (tables()) {
        @if (!enabled()) {
          <p class="mt-5 rounded-lg bg-amber-950 px-4 py-3 text-amber-100">
            Potvrda dolaska preko QR koda je isključena, pa nalepnice još ne rade. Uključi je u
            <a routerLink="/admin/settings" class="font-semibold underline underline-offset-4"
              >podešavanjima</a
            >.
          </p>
        }
        <section aria-labelledby="choose" class="mt-6">
          <h2 id="choose" class="text-lg font-bold text-white">Izaberi stolove</h2>
          @for (zone of zones(); track zone.name) {
            <fieldset class="mt-4">
              <legend class="flex items-center gap-4 font-semibold text-slate-200">
                {{ zone.name }}
                <button
                  type="button"
                  class="min-h-11 text-sm underline underline-offset-4 hover:text-white"
                  (click)="toggleZone(zone)"
                >
                  {{ zone.all ? 'Isključi sve' : 'Izaberi sve' }}
                </button>
              </legend>
              <div class="mt-1 flex flex-wrap gap-2">
                @for (table of zone.tables; track table.tableId) {
                  <label class="choice min-h-11 gap-2 px-3 py-2">
                    <input
                      type="checkbox"
                      class="size-4 accent-emerald-400"
                      [checked]="chosen().has(table.tableId)"
                      (change)="toggle([table.tableId], !chosen().has(table.tableId))"
                    />
                    <span class="font-semibold text-white">Sto {{ table.tableNumber }}</span>
                  </label>
                }
              </div>
            </fieldset>
          } @empty {
            <p class="mt-3 text-slate-400">Sala još nema nijedan sto.</p>
          }
        </section>

        <div class="mt-8 flex flex-wrap items-center gap-4">
          <h2 class="text-lg font-bold text-white">Nalepnice ({{ stickers().length }})</h2>
          <button
            type="button"
            class="btn-primary"
            [disabled]="stickers().length === 0"
            (click)="print()"
          >
            Odštampaj na A4
          </button>
          <p role="status" class="font-semibold text-emerald-300">{{ message() }}</p>
        </div>
        <ul #sheet class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 print:mt-0 print:grid-cols-3">
          @for (sticker of stickers(); track sticker.table.tableId) {
            <li class="break-inside-avoid">
              <div
                class="rounded-xl bg-white p-3 text-center text-black print:border print:border-gray-400"
              >
                <p class="text-sm font-semibold break-words">{{ venue }}</p>
                <p class="text-3xl font-extrabold">Sto {{ sticker.table.tableNumber }}</p>
                <svg
                  class="mx-auto my-1 w-[38mm] max-w-full"
                  [attr.viewBox]="'0 0 ' + sticker.size + ' ' + sticker.size"
                  shape-rendering="crispEdges"
                  role="img"
                  [attr.aria-label]="'QR kod za sto ' + sticker.table.tableNumber"
                >
                  <path [attr.d]="sticker.path" fill="black" />
                </svg>
                <p class="text-sm font-semibold">Imaš rezervaciju? Skeniraj i potvrdi dolazak.</p>
                <p class="text-sm">Ili reci kod konobaru.</p>
              </div>
              <div class="text-center print:hidden">
                @if (replacing() === sticker.table.tableId) {
                  <p role="alert" class="mt-2 text-sm text-slate-200">
                    Stara nalepnica odmah prestaje da radi.
                  </p>
                  <button
                    type="button"
                    class="min-h-11 px-2 text-sm font-semibold text-rose-200 underline underline-offset-4 hover:text-white disabled:opacity-50"
                    [disabled]="busy()"
                    (click)="regenerate(sticker.table)"
                  >
                    Napravi nov
                  </button>
                  <button
                    type="button"
                    class="min-h-11 px-2 text-sm font-semibold text-slate-200 underline underline-offset-4 hover:text-white"
                    (click)="replacing.set(null)"
                  >
                    Zadrži stari
                  </button>
                } @else {
                  <button
                    type="button"
                    class="min-h-11 px-2 text-sm text-slate-400 underline underline-offset-4 hover:text-white"
                    [attr.aria-label]="'Zameni QR kod za sto ' + sticker.table.tableNumber"
                    (click)="replacing.set(sticker.table.tableId)"
                  >
                    Zameni QR kod
                  </button>
                }
              </div>
            </li>
          }
        </ul>
      } @else if (!error()) {
        <div
          class="mt-6 h-96 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje stolova"
        ></div>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableQrPage {
  private readonly api = inject(TableQrApi);
  private readonly settingsApi = inject(VenueSettingsApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');

  protected readonly origin = location.origin;
  protected readonly venue = inject(AuthStore).user()?.restaurant.name ?? '';
  protected readonly tables = signal<TableQr[] | null>(null);
  protected readonly enabled = signal(true);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly error = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly busy = signal(false);
  /** Sto za koji se čeka potvrda zamene koda. */
  protected readonly replacing = signal<string | null>(null);

  protected readonly zones = computed<ZoneTables[]>(() => {
    const groups = new Map<string, TableQr[]>();
    for (const table of this.tables() ?? []) {
      groups.set(table.zoneName, [...(groups.get(table.zoneName) ?? []), table]);
    }
    return [...groups].map(([name, tables]) => ({
      name,
      tables,
      all: tables.every(({ tableId }) => this.chosen().has(tableId)),
    }));
  });
  protected readonly stickers = computed(() =>
    (this.tables() ?? [])
      .filter(({ tableId }) => this.chosen().has(tableId))
      .map((table) => ({ table, ...qrPath(`${this.origin}/t/${table.qrToken}`) })),
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    forkJoin({ tables: this.api.list(), settings: this.settingsApi.get() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ tables, settings }) => {
          this.tables.set(tables);
          this.enabled.set(settings.qrCheckInEnabled);
          this.chosen.set(new Set(tables.map(({ tableId }) => tableId)));
        },
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }

  protected toggleZone({ tables, all }: ZoneTables): void {
    this.toggle(
      tables.map(({ tableId }) => tableId),
      !all,
    );
  }

  protected toggle(ids: string[], on: boolean): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  protected print(): void {
    const sheet = this.sheet()?.nativeElement;
    if (sheet) printSheet(sheet, '190mm', () => 'size: A4; margin: 10mm;');
  }

  protected regenerate({ tableId }: TableQr): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    this.error.set(null);
    this.api.regenerate(tableId).subscribe({
      next: (changed) => {
        this.busy.set(false);
        this.replacing.set(null);
        this.tables.update((tables) =>
          (tables ?? []).map((table) => (table.tableId === tableId ? changed : table)),
        );
        this.message.set(`Sto ${changed.tableNumber} ima nov QR kod. Odštampaj ga ponovo.`);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
