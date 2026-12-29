import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/** Link kojim gost kasnije gleda i otkazuje rezervaciju. */
@Component({
  selector: 'app-manage-link',
  template: `
    <label for="manage-link" class="field-label">Link tvoje rezervacije</label>
    <input
      #field
      id="manage-link"
      class="field"
      readonly
      [value]="url()"
      (focus)="field.select()"
    />
    <p class="mt-2 text-sm text-slate-400">
      Sačuvaj ga. Preko njega vidiš rezervaciju i možeš da je otkažeš najkasnije 60 minuta pre
      početka.
    </p>
    <button type="button" class="btn-secondary mt-4 w-full" (click)="copy(field)">
      {{ copied() ? 'Link je kopiran' : 'Kopiraj link rezervacije' }}
    </button>
    <p role="status" class="sr-only">{{ copied() ? 'Link je kopiran' : '' }}</p>
    @if (failed()) {
      <p role="alert" class="mt-2 text-sm text-amber-200">
        Pregledač nije dozvolio kopiranje. Link je označen, pa ga kopiraj ručno.
      </p>
    }
    <a [href]="url()" target="_blank" rel="noopener noreferrer" class="btn-secondary mt-3 w-full">
      Otvori rezervaciju
    </a>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManageLink {
  readonly token = input.required<string>();

  protected readonly url = computed(() => `${location.origin}/reservations/manage/${this.token()}`);
  protected readonly copied = signal(false);
  protected readonly failed = signal(false);

  protected async copy(field: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.url());
      this.copied.set(true);
      this.failed.set(false);
    } catch {
      field.select();
      this.failed.set(true);
    }
  }
}
