import { computed, inject, Injectable, signal } from '@angular/core';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { FloorLayoutApi } from '../../core/api/floor-layout.api';
import { LayoutZone } from '../../core/models/api.models';
import {
  applyChange,
  DraftTable,
  findProblems,
  moveTo,
  placeNewTable,
  TableChange,
  toDraft,
} from './draft';

/** Nacrt rasporeda jedne zone; server ga dobija tek na čuvanje. */
@Injectable()
export class EditorStore {
  private readonly api = inject(FloorLayoutApi);
  private newTables = 0;

  private readonly loaded = signal<LayoutZone[] | null>(null);
  private readonly activeId = signal<string | null>(null);
  private readonly draft = signal<DraftTable[]>([]);
  private readonly selectedKey = signal<string | null>(null);

  readonly busy = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  /** Server je odbio izmene jer je raspored nečiji drugi noviji. */
  readonly conflict = signal(false);
  readonly message = signal<string | null>(null);

  readonly zones = this.loaded.asReadonly();
  readonly tables = this.draft.asReadonly();
  readonly activeZone = computed(
    () => this.loaded()?.find((zone) => zone.id === this.activeId()) ?? null,
  );
  readonly selected = computed(
    () => this.draft().find((table) => table.key === this.selectedKey()) ?? null,
  );

  private readonly numbersElsewhere = computed(
    () =>
      new Set(
        (this.loaded() ?? [])
          .filter((zone) => zone.id !== this.activeId())
          .flatMap((zone) => zone.tables.map((table) => table.tableNumber)),
      ),
  );
  readonly problems = computed(() => findProblems(this.draft(), this.numbersElsewhere()));
  readonly dirty = computed(
    () => serialize(this.draft()) !== serialize(toDraft(this.activeZone()?.tables ?? [])),
  );
  readonly canSave = computed(() => this.dirty() && this.problems().size === 0 && !this.busy());

  constructor() {
    this.load();
  }

  load(): void {
    this.loadError.set(null);
    this.api.load().subscribe({
      next: (zones) => {
        // Zona sa stolom 1 je prva, kao i na mapi za goste.
        const first = (zone: LayoutZone) => Math.min(...zone.tables.map((t) => t.tableNumber));
        const sorted = [...zones].sort((a, b) => first(a) - first(b));
        this.loaded.set(sorted);
        const current = sorted.find((zone) => zone.id === this.activeId()) ?? sorted[0];
        this.openZone(current?.id ?? null);
      },
      error: (error: unknown) => this.loadError.set(errorMessage(error)),
    });
  }

  openZone(zoneId: string | null): void {
    this.activeId.set(zoneId);
    this.reset();
  }

  /** Odbacuje nesačuvane izmene. */
  reset(): void {
    this.draft.set(toDraft(this.activeZone()?.tables ?? []));
    this.selectedKey.set(null);
    this.clearFeedback();
  }

  select(key: string | null): void {
    this.selectedKey.set(key);
  }

  move(key: string, x: number, y: number): void {
    this.updateTable(key, (table) => moveTo(table, x, y));
  }

  nudge(key: string, dx: number, dy: number): void {
    this.updateTable(key, (table) => moveTo(table, table.x + dx, table.y + dy));
  }

  change(key: string, change: TableChange): void {
    this.updateTable(key, (table) => applyChange(table, change));
  }

  add(): void {
    const numbers = [...this.numbersElsewhere(), ...this.draft().map((t) => t.tableNumber)];
    const table = placeNewTable(
      this.draft(),
      Math.max(0, ...numbers) + 1,
      `nov-${++this.newTables}`,
    );
    this.clearFeedback();
    if (!table) {
      this.error.set('Nema slobodnog mesta za nov sto. Pomeri ili smanji postojeće.');
      return;
    }
    this.draft.update((tables) => [...tables, table]);
    this.selectedKey.set(table.key);
  }

  remove(key: string): void {
    this.clearFeedback();
    this.draft.update((tables) => tables.filter((table) => table.key !== key));
    this.selectedKey.set(null);
  }

  save(): void {
    const zone = this.activeZone();
    if (!zone || !this.canSave()) return;

    const draft = this.draft();
    const kept = new Set(draft.map((table) => table.id));
    this.start();
    this.api
      .save(zone.id, {
        version: zone.layoutVersion,
        tables: draft.map(({ key: _key, ...table }) => table),
        deletedIds: zone.tables.map((t) => t.id).filter((id) => !kept.has(id)),
      })
      .subscribe({
        next: (saved) => {
          const number = this.selected()?.tableNumber;
          this.busy.set(false);
          this.loaded.update((zones) => zones?.map((z) => (z.id === saved.id ? saved : z)) ?? null);
          this.draft.set(toDraft(saved.tables));
          // Nov sto je tek sada dobio ID, pa se izbor prenosi preko broja.
          this.selectedKey.set(saved.tables.find((t) => t.tableNumber === number)?.id ?? null);
          this.message.set('Raspored je sačuvan i vidljiv gostima.');
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  createZone(name: string): void {
    this.start();
    this.api.createZone(name).subscribe({
      next: (zone) => {
        this.busy.set(false);
        this.loaded.update((zones) => [...(zones ?? []), zone]);
        this.openZone(zone.id);
        this.message.set(`Zona „${zone.name}“ je dodata.`);
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  deleteZone(): void {
    const zone = this.activeZone();
    if (!zone) return;
    this.start();
    this.api.deleteZone(zone.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.loaded.update((zones) => zones?.filter((z) => z.id !== zone.id) ?? null);
        this.openZone(this.loaded()?.[0]?.id ?? null);
        this.message.set(`Zona „${zone.name}“ je obrisana.`);
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private updateTable(key: string, update: (table: DraftTable) => DraftTable): void {
    if (this.busy()) return;
    this.clearFeedback();
    this.draft.update((tables) => tables.map((t) => (t.key === key ? update(t) : t)));
  }

  private start(): void {
    this.clearFeedback();
    this.busy.set(true);
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.error.set(errorMessage(error));
    this.conflict.set(errorStatus(error) === 409);
  }

  private clearFeedback(): void {
    this.error.set(null);
    this.conflict.set(false);
    this.message.set(null);
  }
}

function serialize(tables: DraftTable[]): string {
  return JSON.stringify(
    tables.map((t) => [
      t.key,
      t.tableNumber,
      t.capacity,
      t.shape,
      t.x,
      t.y,
      t.width,
      t.height,
      t.rotation,
    ]),
  );
}
