import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { errorMessage, errorStatus } from '../../core/api/api-error';
import { MenuApi } from '../../core/api/menu.api';
import { MenuCategory, MenuItem, MenuItemChanges, NewMenuItem } from '../../core/models/api.models';

interface ItemJob {
  id: string;
  changes: MenuItemChanges;
  /** Izmena iz forme se prikazuje tek kada je server prihvati. */
  done?: (saved: boolean) => void;
}

/**
 * Cenovnik jednog lokala. Brze izmene se vide odmah i šalju redom, a ako
 * server neku odbije, vraća se samo ona. Zahtevi se ne prekidaju izlaskom sa
 * stranice, da poslednja izmena ne bi propala.
 */
@Injectable()
export class MenuStore {
  private readonly api = inject(MenuApi);

  readonly categories = signal<MenuCategory[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal('');
  readonly busy = signal(false);
  private readonly chosenId = signal<string | null>(null);

  readonly selected = computed(() => {
    const list = this.categories();
    return list?.find(({ id }) => id === this.chosenId()) ?? list?.[0] ?? null;
  });

  private readonly jobs: ItemJob[] = [];
  /** Poslednje stanje sa servera, za artikle koji čekaju na čuvanje. */
  private readonly confirmed = new Map<string, MenuItem>();
  private savingOrder = false;
  private orderChanged = false;

  load(): void {
    this.api.get().subscribe({
      next: (categories) => this.categories.set(categories),
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  select(id: string): void {
    this.chosenId.set(id);
  }

  addCategory(name: string, done: () => void): void {
    this.run(this.api.createCategory(name), (category) => {
      this.categories.update((list) => [...(list ?? []), category]);
      this.select(category.id);
      this.message.set(`Kategorija je dodata: ${category.name}.`);
      done();
    });
  }

  renameCategory(id: string, name: string, done: () => void): void {
    this.run(this.api.renameCategory(id, name), (renamed) => {
      this.categories.update(
        (list) =>
          list?.map((category) =>
            category.id === id ? { ...category, name: renamed.name } : category,
          ) ?? null,
      );
      this.message.set('Naziv je sačuvan.');
      done();
    });
  }

  removeCategory({ id, name }: MenuCategory): void {
    this.run(this.api.removeCategory(id), () => {
      this.categories.update((list) => list?.filter((category) => category.id !== id) ?? null);
      this.message.set(`Kategorija je obrisana: ${name}.`);
    });
  }

  moveCategory(id: string, step: -1 | 1): void {
    const list = [...(this.categories() ?? [])];
    const from = list.findIndex((category) => category.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    this.categories.set(list);
    this.message.set(`${list[to].name}: mesto ${to + 1} od ${list.length}.`);
    this.saveOrder();
  }

  addItem(item: NewMenuItem, done: () => void): void {
    this.run(this.api.createItem(item), (created) => {
      this.place(created);
      this.message.set(`Artikal je dodat: ${created.name}.`);
      done();
    });
  }

  updateItem(item: MenuItem, changes: MenuItemChanges, done?: (saved: boolean) => void): void {
    this.error.set(null);
    this.message.set('');
    if (!this.confirmed.has(item.id)) this.confirmed.set(item.id, item);
    this.jobs.push({ id: item.id, changes, done });
    this.show(item.id);
    if (this.jobs.length === 1) this.sendNext();
  }

  removeItem({ id, name }: MenuItem): void {
    this.run(this.api.removeItem(id), () => {
      this.withdraw(id);
      this.message.set(`Artikal je obrisan: ${name}.`);
    });
  }

  private sendNext(): void {
    const job = this.jobs[0];
    if (!job) return;
    this.api.updateItem(job.id, job.changes).subscribe({
      next: (saved) => {
        this.confirmed.set(job.id, saved);
        this.finish(job, true);
      },
      error: (error: unknown) => {
        this.fail(error);
        this.finish(job, false);
      },
    });
  }

  private finish(job: ItemJob, saved: boolean): void {
    this.jobs.shift();
    this.show(job.id);
    if (!this.jobs.some(({ id }) => id === job.id)) this.confirmed.delete(job.id);
    job.done?.(saved);
    this.sendNext();
  }

  /** Stanje sa servera uz brze izmene koje još čekaju. */
  private show(id: string): void {
    const base = this.confirmed.get(id);
    if (!base) return;
    this.place(
      this.jobs
        .filter((job) => job.id === id && !job.done)
        .reduce<MenuItem>((item, { changes }) => ({ ...item, ...changes }), base),
    );
  }

  private saveOrder(): void {
    if (this.savingOrder) {
      this.orderChanged = true;
      return;
    }
    this.savingOrder = true;
    this.orderChanged = false;
    this.error.set(null);
    this.api.reorderCategories((this.categories() ?? []).map(({ id }) => id)).subscribe({
      next: () => {
        this.savingOrder = false;
        if (this.orderChanged) this.saveOrder();
      },
      error: (error: unknown) => {
        this.savingOrder = false;
        this.message.set('');
        this.error.set(errorMessage(error));
        this.load();
      },
    });
  }

  private place(item: MenuItem): void {
    this.categories.update(
      (list) =>
        list?.map((category) => {
          const rest = category.items.filter(({ id }) => id !== item.id);
          if (category.id !== item.categoryId) {
            return rest.length === category.items.length ? category : { ...category, items: rest };
          }
          const items = [...rest, item].sort((a, b) => a.name.localeCompare(b.name, 'sr-Latn'));
          return { ...category, items };
        }) ?? null,
    );
  }

  private withdraw(itemId: string): void {
    this.categories.update(
      (list) =>
        list?.map((category) => ({
          ...category,
          items: category.items.filter(({ id }) => id !== itemId),
        })) ?? null,
    );
  }

  private run<T>(action: Observable<T>, done: (result: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.message.set('');
    action.subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.fail(error);
      },
    });
  }

  private fail(error: unknown): void {
    this.error.set(errorMessage(error));
    // Neko drugi je u međuvremenu obrisao stavku.
    if (errorStatus(error) === 404) this.load();
  }
}
