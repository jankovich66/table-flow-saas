/** Tipovi usklađeni sa DTO klasama iz /backend. Datumi su ISO stringovi. */

export type TableShape = 'ROUND' | 'RECTANGLE';
export type TableStatus = 'FREE' | 'HELD' | 'RESERVED' | 'OCCUPIED';
export type ReservationStatus = 'HELD' | 'CONFIRMED' | 'WALK_IN' | 'CANCELLED' | 'COMPLETED';

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string;
  city: string;
  openingTime: string;
  closingTime: string;
  imageUrl: string | null;
}

export interface FloorZone {
  id: string;
  name: string;
}

export interface TableAvailability {
  id: string;
  zoneId: string;
  tableNumber: number;
  capacity: number;
  shape: TableShape;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  status: TableStatus;
  occupiedUntil: string | null;
  expiresAt: string | null;
}

export interface RestaurantAvailability {
  restaurant: Restaurant;
  startTime: string;
  endTime: string;
  zones: FloorZone[];
  tables: TableAvailability[];
}

export interface Reservation {
  id: string;
  restaurantId: string;
  tableId: string;
  startTime: string;
  endTime: string;
  guestCount: number;
  guestName: string | null;
  guestPhone: string | null;
  status: ReservationStatus;
  expiresAt: string | null;
}

export interface HoldRequest {
  restaurantId: string;
  tableId: string;
  startTime: string;
  guestCount: number;
  durationMinutes: number;
}

export interface ConfirmRequest {
  guestName: string;
  guestPhone: string;
  guestCount: number;
}

export interface TableStatusChangedEvent {
  restaurantId: string;
  tableId: string;
  status: TableStatus;
  /** Status važi za termin od startTime do endTime. */
  startTime: string;
  endTime: string;
  occupiedUntil: string | null;
  expiresAt: string | null;
  reason: 'HOLD' | 'CONFIRM' | 'WALK_IN' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
}

export type RoomAck = { ok: true; restaurantId: string } | { ok: false; error: string };

export interface StaffRestaurant {
  id: string;
  name: string;
  slug: string;
}

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF';
  restaurant: StaffRestaurant;
}

export interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: StaffUser;
}

export interface StaffReservation extends Reservation {
  tableNumber: number;
}

export interface WalkInRequest {
  restaurantId: string;
  tableId: string;
  guestCount: number;
  durationMinutes: number;
}

export interface LayoutTable {
  id: string;
  tableNumber: number;
  capacity: number;
  shape: TableShape;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface LayoutZone {
  id: string;
  name: string;
  layoutVersion: number;
  tables: LayoutTable[];
}

export interface SaveLayoutRequest {
  version: number;
  tables: (Omit<LayoutTable, 'id'> & { id?: string })[];
  deletedIds: string[];
}

export interface FloorLayoutUpdatedEvent {
  restaurantId: string;
  zoneId: string;
}
