import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { MenuCategory } from '../../core/models/api.models';
import { MenuStore } from './menu.store';

@Component({
  selector: 'app-category-list',
  template: `
    <h2 class="text-lg font-bold text-white">Kategorije</h2>
    <ul class="mt-3 divide-y divide-slate-800 border-y border-slate-800">
      @for (category of store.categories(); track category.id; let first = $first, last = $last) {
        @let current = category.id === store.selected()?.id;
        <li [class.bg-slate-900]="current">
          <div class="flex items-center">
            <button
              type="button"
              class="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 px-3 text-left transition-colors hover:text-white"
              [class]="current ? 'font-bold text-white' : 'font-medium text-slate-300'"
              [attr.aria-current]="current ? 'true' : null"
              (click)="choose(category)"
            >
              <span class="min-w-0 py-2 break-words">{{ category.name }}</span>
              <span class="text-sm font-normal text-slate-400 tabular-nums">{{
                category.items.length
              }}</span>
            </button>
            <button
              type="button"
              class="size-11 shrink-0 rounded-lg text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-30"
              [id]="'up-' + category.id"
              [disabled]="first"
              [attr.aria-label]="'Pomeri nagore: ' + category.name"
              (click)="move(category, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="size-11 shrink-0 rounded-lg text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-30"
              [id]="'down-' + category.id"
              [disabled]="last"
              [attr.aria-label]="'Pomeri nadole: ' + category.name"
              (click)="move(category, 1)"
            >
              ↓
            </button>
          </div>
          @if (current) {
            @if (renaming() === category.id) {
              <form
                class="flex flex-wrap gap-2 px-3 pb-3"
                (submit)="rename($event, category, name)"
              >
                <input
                  #name
                  id="category-rename"
                  class="field min-w-40 flex-1"
                  aria-label="Novi naziv kategorije"
                  maxlength="60"
                  autocomplete="off"
                  [value]="category.name"
                  (keydown.escape)="renaming.set(null)"
                />
                <button class="btn-primary" [disabled]="store.busy()">Sačuvaj</button>
                <button type="button" class="btn-secondary" (click)="renaming.set(null)">
                  Otkaži
                </button>
              </form>
            } @else {
              <div class="flex gap-1 pb-1 text-sm font-semibold">
                <button
                  type="button"
                  class="h-11 rounded-lg px-3 text-slate-300 hover:text-white"
                  (click)="startRename(category)"
                >
                  Preimenuj
                </button>
                <button
                  type="button"
                  class="h-11 rounded-lg px-3 text-rose-200 hover:text-white disabled:opacity-50"
                  [disabled]="store.busy()"
                  (click)="store.removeCategory(category)"
                >
                  Obriši
                </button>
              </div>
            }
          }
        </li>
      }
    </ul>
    <form class="mt-4" (submit)="add($event, newName)">
      <label class="field-label" for="new-category">Nova kategorija</label>
      <div class="flex gap-2">
        <input
          #newName
          id="new-category"
          class="field"
          maxlength="60"
          autocomplete="off"
          placeholder="npr. Kafe"
        />
        <button class="btn-secondary shrink-0" [disabled]="store.busy()">Dodaj</button>
      </div>
    </form>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryList {
  protected readonly store = inject(MenuStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly renaming = signal<string | null>(null);

  protected choose(category: MenuCategory): void {
    this.renaming.set(null);
    this.store.select(category.id);
  }

  protected move(category: MenuCategory, step: -1 | 1): void {
    this.store.moveCategory(category.id, step);
    // Premeštanje reda u DOM-u gubi fokus; na ivici liste je dugme isključeno.
    const [same, opposite] = step < 0 ? ['up-', 'down-'] : ['down-', 'up-'];
    this.focusFirst([same + category.id, opposite + category.id]);
  }

  protected startRename(category: MenuCategory): void {
    this.renaming.set(category.id);
    this.focusFirst(['category-rename']);
  }

  protected rename(event: Event, category: MenuCategory, input: HTMLInputElement): void {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    if (name === category.name) return this.renaming.set(null);
    this.store.renameCategory(category.id, name, () => this.renaming.set(null));
  }

  protected add(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    this.store.addCategory(name, () => (input.value = ''));
  }

  private focusFirst(ids: string[]): void {
    afterNextRender(
      () =>
        ids
          .map((id) => this.host.nativeElement.querySelector<HTMLElement>(`[id="${id}"]`))
          .find((element) => element && !element.matches(':disabled'))
          ?.focus(),
      { injector: this.injector },
    );
  }
}
