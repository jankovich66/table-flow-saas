import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FixtureType } from '../../core/models/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { HasUnsavedChanges } from '../../core/unsaved-changes.guard';
import { Notice } from '../../shared/notice';
import { ZoneTabs } from '../floor-plan/zone-tabs';
import { EditorCanvas } from './editor-canvas';
import { FIXTURE_NAME } from './draft';
import { EditorStore } from './editor.store';
import { FixtureInspector } from './fixture-inspector';
import { TableInspector } from './table-inspector';

@Component({
  selector: 'app-floor-editor-page',
  imports: [EditorCanvas, FixtureInspector, Notice, TableInspector, ZoneTabs],
  providers: [EditorStore],
  template: `
    <main class="px-4 py-5 sm:px-6">
      <header class="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Uređivanje sale
          </h1>
          <p class="mt-1 text-slate-400">{{ restaurantName() }}</p>
        </div>
        <div class="flex flex-wrap gap-3">
          <button
            type="button"
            class="btn-secondary"
            [disabled]="!store.dirty() || store.busy()"
            (click)="store.reset()"
          >
            Poništi izmene
          </button>
          <button
            type="button"
            class="btn-primary"
            [disabled]="!store.canSave()"
            (click)="store.save()"
          >
            Sačuvaj raspored
          </button>
        </div>
      </header>

      @if (store.loadError(); as message) {
        <app-notice
          class="mt-5 block"
          [message]="message"
          actionLabel="Pokušaj ponovo"
          (action)="store.load()"
        />
      }
      @if (store.error(); as message) {
        <app-notice
          class="mt-5 block"
          [message]="message"
          [actionLabel]="store.conflict() ? 'Učitaj ponovo' : 'U redu'"
          (action)="store.conflict() ? reload() : store.error.set(null)"
        />
      }

      @if (store.zones(); as zones) {
        <div class="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section class="space-y-4" aria-label="Raspored">
            <div class="flex flex-wrap items-center gap-3">
              @if (zones.length > 0) {
                <app-zone-tabs
                  [zones]="zones"
                  [activeId]="store.activeZone()?.id ?? null"
                  (selected)="switchZone($event)"
                />
              }
              @if (addingZone()) {
                <form class="flex gap-2" (submit)="createZone($event, zoneName.value)">
                  <input
                    #zoneName
                    class="field w-40"
                    aria-label="Ime nove zone"
                    placeholder="Ime zone"
                    maxlength="60"
                    required
                  />
                  <button type="submit" class="btn-primary" [disabled]="store.busy()">Dodaj</button>
                  <button type="button" class="btn-secondary" (click)="addingZone.set(false)">
                    Odustani
                  </button>
                </form>
              } @else {
                <button type="button" class="btn-secondary" (click)="addingZone.set(true)">
                  Nova zona
                </button>
              }
            </div>

            @if (store.activeZone()) {
              <app-editor-canvas
                [tables]="store.tables()"
                [fixtures]="store.fixtures()"
                [selectedKey]="store.selected()?.key ?? store.selectedFixture()?.key ?? null"
                [problems]="store.problems()"
                (selected)="store.select($event)"
                (moved)="store.move($event.key, $event.x, $event.y)"
                (resized)="store.resize($event.key, $event, $event.edge)"
                (nudged)="store.nudge($event.key, $event.dx, $event.dy)"
              />
            } @else {
              <p class="text-slate-400">
                Restoran još nema zone. Dodaj prvu da bi rasporedio stolove.
              </p>
            }
            <p role="status" class="min-h-6 font-semibold text-white">{{ status() }}</p>
          </section>

          @if (store.activeZone(); as zone) {
            <section aria-label="Svojstva">
              <button
                type="button"
                class="btn-secondary w-full"
                [disabled]="store.busy()"
                (click)="store.add()"
              >
                Dodaj novi sto
              </button>
              <div role="group" aria-labelledby="add-fixture" class="mt-4 mb-6">
                <span id="add-fixture" class="field-label">Dodaj element</span>
                <div class="grid grid-cols-4 gap-2">
                  @for (option of fixtureTypes; track option.type) {
                    <button
                      type="button"
                      class="h-11 rounded-lg border border-slate-700 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50"
                      [disabled]="store.busy()"
                      (click)="store.addFixture(option.type)"
                    >
                      {{ option.name }}
                    </button>
                  }
                </div>
              </div>
              @if (store.selected(); as table) {
                <app-table-inspector
                  [table]="table"
                  [problems]="store.problems().get(table.key) ?? []"
                  [disabled]="store.busy()"
                  (changed)="store.change(table.key, $event)"
                  (removed)="store.remove(table.key)"
                />
              } @else if (store.selectedFixture(); as fixture) {
                <app-fixture-inspector
                  [fixture]="fixture"
                  [problems]="store.problems().get(fixture.key) ?? []"
                  [disabled]="store.busy()"
                  (changed)="store.changeFixture(fixture.key, $event)"
                  (removed)="store.remove(fixture.key)"
                />
              } @else {
                <p class="text-slate-400">
                  Izaberi sto ili element da mu promeniš svojstva, ili ga prevuci na novo mesto.
                  Izabrano se pomera i strelicama.
                </p>
                @if (store.tables().length === 0) {
                  <button
                    type="button"
                    class="mt-6 h-11 w-full rounded-lg border border-rose-500/50 font-semibold text-rose-200 transition-colors hover:bg-rose-950 disabled:opacity-50"
                    [disabled]="store.busy() || store.dirty()"
                    (click)="store.deleteZone()"
                  >
                    Obriši praznu zonu „{{ zone.name }}“
                  </button>
                  @if (store.dirty()) {
                    <p class="mt-2 text-sm text-slate-400">Prvo sačuvaj raspored bez stolova.</p>
                  }
                }
              }
            </section>
          }
        </div>
      } @else if (!store.loadError()) {
        <div
          class="mt-5 aspect-[8/5] max-h-[70dvh] w-full animate-pulse rounded-2xl bg-slate-900"
          role="status"
          aria-label="Učitavanje rasporeda"
        ></div>
      }
    </main>
  `,
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FloorEditorPage implements HasUnsavedChanges {
  protected readonly store = inject(EditorStore);
  private readonly auth = inject(AuthStore);

  protected readonly restaurantName = computed(() => this.auth.user()?.restaurant.name ?? '');
  protected readonly fixtureTypes = (['BAR', 'ENTRANCE', 'WALL', 'RESTROOM'] as FixtureType[]).map(
    (type) => ({ type, name: FIXTURE_NAME[type] }),
  );
  protected readonly addingZone = signal(false);
  protected readonly status = computed(() => {
    const message = this.store.message();
    if (message) return message;
    if (this.store.problems().size > 0) return 'Ispravi ono što je označeno crveno pre čuvanja.';
    return this.store.dirty() ? 'Imaš nesačuvane izmene.' : '';
  });

  confirmDiscard(): boolean {
    return (
      !this.store.dirty() || confirm('Nesačuvane izmene rasporeda će biti izgubljene. Nastavi?')
    );
  }

  protected switchZone(zoneId: string): void {
    if (zoneId !== this.store.activeZone()?.id && this.confirmDiscard()) {
      this.store.openZone(zoneId);
    }
  }

  protected createZone(event: Event, name: string): void {
    event.preventDefault();
    if (!name.trim() || !this.confirmDiscard()) return;
    this.addingZone.set(false);
    this.store.createZone(name.trim());
  }

  protected reload(): void {
    if (this.confirmDiscard()) this.store.load();
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.dirty()) event.preventDefault();
  }
}
