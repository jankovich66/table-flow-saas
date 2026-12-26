import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PaymentMethod } from '../../core/models/api.models';
import { Notice } from '../../shared/notice';
import { formatWhole } from '../../shared/whole-numbers';
import { PAYMENT_LABEL } from '../pos/pos-view';
import { formatDate, PRESETS } from './period';
import { ReportsStore } from './reports.store';

const METHODS: { id: PaymentMethod; color: string }[] = [
  { id: 'CASH', color: 'bg-slate-100' },
  { id: 'CARD', color: 'bg-sky-400' },
  { id: 'OTHER', color: 'bg-slate-500' },
];

@Component({
  selector: 'app-reports-page',
  imports: [Notice],
  providers: [ReportsStore],
  template: `
    <main class="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Izveštaji / Pazar
      </h1>
      <p class="mt-1 text-slate-400">{{ store.restaurant?.name }}</p>

      <div class="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Period">
          @for (preset of presets; track preset.id) {
            <button
              type="button"
              class="h-11 rounded-lg px-4 font-semibold transition-colors"
              [class]="
                store.preset() === preset.id
                  ? 'bg-slate-100 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              "
              [attr.aria-pressed]="store.preset() === preset.id"
              (click)="problem.set(null); store.choose(preset.id)"
            >
              {{ preset.label }}
            </button>
          }
        </div>
        <form class="flex flex-wrap items-end gap-2" (submit)="apply($event, from.value, to.value)">
          <div>
            <label class="field-label" for="report-from">Od</label>
            <input
              #from
              id="report-from"
              type="date"
              class="field w-40"
              [value]="store.report()?.from ?? ''"
            />
          </div>
          <div>
            <label class="field-label" for="report-to">Do</label>
            <input
              #to
              id="report-to"
              type="date"
              class="field w-40"
              [value]="store.report()?.to ?? ''"
            />
          </div>
          <button class="btn-secondary">Prikaži</button>
        </form>
      </div>
      @if (problem(); as message) {
        <p role="alert" class="mt-3 text-rose-300">{{ message }}</p>
      }
      @if (store.error(); as message) {
        <app-notice
          class="mt-4"
          [message]="message"
          actionLabel="Pokušaj ponovo"
          (action)="store.load()"
        />
      }

      @if (store.report(); as report) {
        <div class="mt-6 transition-opacity duration-200" [class.opacity-50]="store.switching()">
          <section
            aria-label="Pazar"
            class="grid gap-6 rounded-2xl bg-slate-900 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
          >
            <div>
              <h2 class="font-semibold text-slate-300">
                Promet, {{ date(report.from) }}
                @if (report.to !== report.from) {
                  – {{ date(report.to) }}
                }
              </h2>
              <p
                class="mt-1 text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl"
              >
                {{ whole(report.totals.revenueRsd) }} RSD
              </p>
              @if (report.dayStartsAt !== '00:00') {
                <p class="mt-2 text-sm text-slate-400">
                  Radni dan traje od {{ report.dayStartsAt }} do {{ report.dayStartsAt }} narednog
                  dana.
                </p>
              }
              <dl class="mt-5 grid grid-cols-3 gap-4">
                <div>
                  <dt class="text-sm text-slate-400">Naplaćenih računa</dt>
                  <dd class="text-xl font-bold text-white tabular-nums">
                    {{ whole(report.totals.paidOrders) }}
                  </dd>
                </div>
                <div>
                  <dt class="text-sm text-slate-400">Prosečan račun</dt>
                  <dd class="text-xl font-bold text-white tabular-nums">
                    {{ whole(report.totals.averageRsd) }}
                  </dd>
                </div>
                <div>
                  <dt class="text-sm text-slate-400">Odobreni popusti</dt>
                  <dd class="text-xl font-bold text-white tabular-nums">
                    {{ whole(report.totals.discountRsd) }}
                  </dd>
                </div>
              </dl>
            </div>
            <div>
              <h2 class="font-semibold text-slate-300">Način plaćanja</h2>
              <div
                class="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-800"
                aria-hidden="true"
              >
                @for (row of payments(); track row.id) {
                  <div [class]="row.color" [style.width.%]="row.share"></div>
                }
              </div>
              <dl class="mt-3 divide-y divide-slate-800">
                @for (row of payments(); track row.id) {
                  <div class="flex items-center gap-3 py-2">
                    <span class="size-3 rounded-full" [class]="row.color" aria-hidden="true"></span>
                    <dt class="flex-1">{{ row.label }}</dt>
                    <dd class="text-sm text-slate-400 tabular-nums">{{ row.percent }}%</dd>
                    <dd class="min-w-28 text-right font-bold text-white tabular-nums">
                      {{ whole(row.amount) }} RSD
                    </dd>
                  </div>
                }
              </dl>
            </div>
          </section>

          @if (store.includesToday() && report.openOrders.count > 0) {
            <p class="mt-4 rounded-xl bg-amber-950 px-5 py-3 text-amber-100">
              Još nenaplaćeno: <strong>{{ whole(report.openOrders.totalRsd) }} RSD</strong> na
              otvorenim računima ({{ report.openOrders.count }}). Nije uračunato u promet.
            </p>
          }

          <section class="mt-8" aria-labelledby="staff-heading">
            <h2 id="staff-heading" class="text-lg font-bold text-white">Promet po radniku</h2>
            <p class="text-sm text-slate-400">
              Iznos pripada radniku koji je naplatio račun, pa se poklapa sa novcem koji predaje.
            </p>
            @if (report.staff.length > 0) {
              <div class="mt-3 overflow-x-auto [scrollbar-width:thin]">
                <table class="w-full min-w-[40rem] text-right tabular-nums">
                  <thead class="text-sm text-slate-400">
                    <tr class="border-b border-slate-700">
                      <th scope="col" class="py-2 pr-3 text-left font-medium">Radnik</th>
                      <th scope="col" class="px-3 font-medium">Otvorio</th>
                      <th scope="col" class="px-3 font-medium">Naplatio</th>
                      @for (method of methods; track method.id) {
                        <th scope="col" class="px-3 font-medium">{{ labels[method.id] }}</th>
                      }
                      <th scope="col" class="py-2 pl-3 font-medium">Ukupno</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-800">
                    @for (row of report.staff; track row.userId) {
                      <tr>
                        <th
                          scope="row"
                          class="max-w-52 py-3 pr-3 text-left font-semibold break-words text-white"
                        >
                          {{ row.name }}
                        </th>
                        <td class="px-3">{{ row.openedOrders }}</td>
                        <td class="px-3">{{ row.paidOrders }}</td>
                        @for (method of methods; track method.id) {
                          <td class="px-3">{{ whole(row.payments[method.id]) }}</td>
                        }
                        <td class="py-3 pl-3 font-bold text-white">{{ whole(row.revenueRsd) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <p class="mt-3 text-slate-400">U ovom periodu nema računa.</p>
            }
          </section>

          <div class="mt-8 grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="items-heading">
              <h2 id="items-heading" class="text-lg font-bold text-white">
                Najprodavaniji artikli
              </h2>
              <p class="text-sm text-slate-400">Prihod je pre popusta na račun.</p>
              @if (report.topItems.length > 0) {
                <table class="mt-3 w-full text-right tabular-nums">
                  <thead class="text-sm text-slate-400">
                    <tr class="border-b border-slate-700">
                      <th scope="col" class="py-2 pr-3 text-left font-medium">Artikal</th>
                      <th scope="col" class="px-3 font-medium">Količina</th>
                      <th scope="col" class="py-2 pl-3 font-medium">Prihod (RSD)</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-800">
                    @for (item of report.topItems; track item.menuItemId) {
                      <tr>
                        <th scope="row" class="py-2.5 pr-3 text-left font-semibold text-white">
                          {{ item.name }}
                        </th>
                        <td class="px-3">{{ whole(item.quantity) }}</td>
                        <td class="py-2.5 pl-3 font-bold text-white">
                          {{ whole(item.revenueRsd) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              } @else {
                <p class="mt-3 text-slate-400">U ovom periodu ništa nije prodato.</p>
              }
            </section>

            <section aria-labelledby="visits-heading">
              <h2 id="visits-heading" class="text-lg font-bold text-white">Gosti i rezervacije</h2>
              <p class="text-sm text-slate-400">Po vremenu početka termina.</p>
              <dl class="mt-3 divide-y divide-slate-800 border-t border-slate-700">
                @for (row of visits(); track row.label) {
                  <div class="flex justify-between gap-4 py-2.5">
                    <dt>{{ row.label }}</dt>
                    <dd class="font-bold text-white tabular-nums">{{ whole(row.count) }}</dd>
                  </div>
                }
              </dl>
            </section>
          </div>
        </div>
      } @else if (!store.error()) {
        <div
          class="mt-6 h-72 animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje izveštaja"
        ></div>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsPage {
  protected readonly store = inject(ReportsStore);
  protected readonly presets = PRESETS;
  protected readonly methods = METHODS;
  protected readonly labels = PAYMENT_LABEL;
  protected readonly whole = formatWhole;
  protected readonly date = formatDate;
  protected readonly problem = signal<string | null>(null);

  protected readonly payments = computed(() => {
    const report = this.store.report();
    if (!report) return [];
    return METHODS.map((method) => {
      const amount = report.payments[method.id];
      const share = report.totals.revenueRsd ? (amount / report.totals.revenueRsd) * 100 : 0;
      return {
        ...method,
        label: PAYMENT_LABEL[method.id],
        amount,
        share,
        percent: Math.round(share),
      };
    });
  });
  protected readonly visits = computed(() => {
    const counts = this.store.report()?.reservations;
    if (!counts) return [];
    return [
      { label: 'Potvrđene, na čekanju', count: counts.confirmed },
      { label: 'Došli sa rezervacijom', count: counts.seated },
      { label: 'Gosti bez rezervacije (walk-in)', count: counts.walkIn },
      { label: 'Nisu se pojavili', count: counts.noShow },
      { label: 'Otkazane', count: counts.cancelled },
    ];
  });

  protected apply(event: Event, from: string, to: string): void {
    event.preventDefault();
    this.problem.set(
      !from || !to
        ? 'Izaberi oba datuma.'
        : from > to
          ? 'Početni datum mora biti pre krajnjeg.'
          : null,
    );
    if (!this.problem()) this.store.chooseDates({ from, to });
  }
}
