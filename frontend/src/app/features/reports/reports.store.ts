import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, filter, map, of, Subject, switchMap } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { PosApi } from '../../core/api/pos.api';
import { AuthStore } from '../../core/auth/auth.store';
import { Report } from '../../core/models/api.models';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { businessDate, Period, periodOf, Preset } from './period';

const EVENT_DEBOUNCE_MS = 500;

@Injectable()
export class ReportsStore {
  private readonly api = inject(PosApi);
  private readonly load$ = new Subject<void>();
  private readonly dayStartsAt = signal<string | null>(null);
  private readonly custom = signal<Period | null>(null);

  readonly restaurant = inject(AuthStore).user()?.restaurant ?? null;
  readonly preset = signal<Preset | null>('today');
  readonly report = signal<Report | null>(null);
  /** Učitava se drugi period; tiho osvežavanje posle naplate ne zatamnjuje stranu. */
  readonly switching = signal(false);
  readonly error = signal<string | null>(null);
  /** Period koji je prikazan obuhvata i dan koji još traje. */
  readonly includesToday = computed(() => {
    const report = this.report();
    if (!report) return false;
    const today = businessDate(new Date(), report.dayStartsAt);
    return report.from <= today && report.to >= today;
  });

  constructor() {
    this.load$
      .pipe(
        switchMap(() => {
          return this.api.report(this.period()).pipe(
            map((report) => ({ report, error: null })),
            catchError((error: unknown) => of({ report: null, error })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ report, error }) => {
        this.switching.set(false);
        this.error.set(report ? null : errorMessage(error));
        if (!report) return;
        this.report.set(report);
        this.dayStartsAt.set(report.dayStartsAt);
      });

    if (this.restaurant) {
      inject(RealtimeService)
        .watch(this.restaurant.id)
        .pipe(
          filter(({ type }) => type === 'pos'),
          debounceTime(EVENT_DEBOUNCE_MS),
          takeUntilDestroyed(),
        )
        .subscribe(() => {
          if (this.includesToday()) this.load();
        });
    }
    this.load();
  }

  load(): void {
    this.load$.next();
  }

  choose(preset: Preset): void {
    this.preset.set(preset);
    this.switching.set(true);
    this.load();
  }

  chooseDates(period: Period): void {
    this.preset.set(null);
    this.custom.set(period);
    this.switching.set(true);
    this.load();
  }

  /** Kada počinje današnji radni dan zna server, pa se „Danas“ šalje bez datuma. */
  private period(): Period | undefined {
    const preset = this.preset();
    if (!preset) return this.custom() ?? undefined;
    if (preset === 'today') return undefined;
    return periodOf(preset, businessDate(new Date(), this.dayStartsAt() ?? '00:00'));
  }
}
