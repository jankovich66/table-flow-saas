export const FLOOR_LAYOUT_UPDATED = 'floorLayoutUpdated';

/** Klijenti posle ovoga ponovo učitavaju stolove. */
export interface FloorLayoutUpdatedEvent {
  restaurantId: string;
  zoneId: string;
}
