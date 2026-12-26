export const POS_ORDER_UPDATED = 'posOrderUpdated';

/**
 * Računi ili cenovnik su promenjeni. Soba lokala je javna, zato događaj ne nosi
 * ni sto ni iznos: kase stanje učitavaju preko prijave.
 */
export interface PosOrderUpdatedEvent {
  restaurantId: string;
}
