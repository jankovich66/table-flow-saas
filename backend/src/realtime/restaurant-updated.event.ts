export const RESTAURANT_UPDATED = 'restaurantUpdated';

/** Podešavanja lokala su promenjena; klijenti ih ponovo učitavaju. */
export interface RestaurantUpdatedEvent {
  restaurantId: string;
}
