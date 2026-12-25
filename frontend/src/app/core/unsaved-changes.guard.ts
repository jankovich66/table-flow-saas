import { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedChanges {
  /** Pita korisnika samo ako ima šta da izgubi. */
  confirmDiscard(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) =>
  page.confirmDiscard();
