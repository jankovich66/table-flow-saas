/** Tipovi usklađeni sa DTO klasama iz /backend. Datumi su ISO stringovi. */

export type TableShape = 'ROUND' | 'RECTANGLE';
export type TableStatus = 'FREE' | 'HELD' | 'RESERVED' | 'OCCUPIED';
export type FixtureType = 'BAR' | 'ENTRANCE' | 'WALL' | 'RESTROOM';
export type ReservationStatus =
  'HELD' | 'CONFIRMED' | 'SEATED' | 'WALK_IN' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';

export type VenueType = 'RESTAURANT' | 'CAFE';
export type BookingMode = 'RESERVATIONS_AND_LIVE' | 'LIVE_ONLY';

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string;
  city: string;
  openingTime: string;
  closingTime: string;
  /** Posle ovog vremena se gosti ne primaju. */
  lastSeatingTime: string | null;
  defaultReservationDurationMinutes: number;
  imageUrl: string | null;
  venueType: VenueType;
  /** LIVE_ONLY: bez rezervacija, gosti samo vide slobodne stolove. */
  bookingMode: BookingMode;
}

export type UpdateVenueRequest = Partial<Omit<Restaurant, 'id' | 'slug'>>;

export interface VenueSettings extends Restaurant {
  /** Potvrđene rezervacije koje tek predstoje. */
  upcomingReservations: number;
  upcomingOutsideHours: number;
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
  fixtures: FloorFixture[];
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

export interface ConfirmedReservation extends Reservation {
  /** Tajni deo linka za gosta. */
  manageToken: string;
}

/** Rezervacija onako kako je vidi gost preko svog linka. */
export interface ManagedReservation {
  restaurantName: string;
  restaurantSlug: string;
  address: string;
  city: string;
  zoneName: string;
  tableNumber: number;
  startTime: string;
  endTime: string;
  guestCount: number;
  guestName: string | null;
  status: ReservationStatus;
  canCancel: boolean;
  cancelUntil: string;
}

export interface HoldRequest {
  restaurantId: string;
  tableId: string;
  startTime: string;
  guestCount: number;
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
  reason:
    | 'HOLD'
    | 'CONFIRM'
    | 'WALK_IN'
    | 'SEATED'
    | 'EXTENDED'
    | 'COMPLETED'
    | 'NO_SHOW'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'TRANSFERRED';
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
  /** Prijavljen PIN-om: samo kasa i konobar panel. */
  posOnly: boolean;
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

export interface LayoutFixture {
  id: string;
  type: FixtureType;
  /** Prazno ako element nema natpis. */
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface FloorFixture extends LayoutFixture {
  zoneId: string;
}

export interface LayoutZone {
  id: string;
  name: string;
  layoutVersion: number;
  tables: LayoutTable[];
  fixtures: LayoutFixture[];
}

export interface SaveLayoutRequest {
  version: number;
  tables: (Omit<LayoutTable, 'id'> & { id?: string })[];
  deletedIds: string[];
  /** Svi elementi zone; izostavljeni se brišu. */
  fixtures: (Omit<LayoutFixture, 'id'> & { id?: string })[];
}

export interface FloorLayoutUpdatedEvent {
  restaurantId: string;
  zoneId: string;
}

export interface RestaurantUpdatedEvent {
  restaurantId: string;
}

export interface NewAccount {
  name: string;
  email: string;
  password: string;
}

export interface RegisterRestaurantRequest {
  owner: NewAccount;
  restaurant: {
    name: string;
    city: string;
    address: string;
    description: string;
    openingTime: string;
    closingTime: string;
    lastSeatingTime: string;
    defaultReservationDurationMinutes: number;
    imageUrl: string;
    venueType: VenueType;
    bookingMode: BookingMode;
  };
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'STAFF';
  createdAt: string;
  deactivatedAt: string | null;
  hasPin: boolean;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  /** Celi dinari. */
  priceRsd: number;
  sku: string | null;
  /** Ručni prekidač, nezavisan od zaliha. */
  isAvailable: boolean;
  trackStock: boolean;
  stockQuantity: number | null;
}

export interface MenuCategory {
  id: string;
  name: string;
  sortOrder: number;
  items: MenuItem[];
}

export type NewMenuItem = Pick<MenuItem, 'categoryId' | 'name' | 'priceRsd'> &
  Partial<Omit<MenuItem, 'id'>>;

export type MenuItemChanges = Partial<Omit<MenuItem, 'id'>>;

export type OrderStatus = 'OPEN' | 'PAID' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'CARD' | 'OTHER';

export interface OrderItem {
  id: string;
  menuItemId: string;
  /** Naziv i cena iz trenutka kucanja. */
  itemNameSnapshot: string;
  unitPriceRsd: number;
  quantity: number;
  note: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  tableId: string;
  tableNumber: number;
  reservationId: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  discountPercent: number;
  /** Dok je OPEN zbir stavki, a posle naplate konačan iznos. */
  totalRsd: number;
  note: string | null;
  openedAt: string;
  closedAt: string | null;
  openedBy: string;
  closedBy: string | null;
  items: OrderItem[];
}

export interface PosState {
  zones: FloorZone[];
  fixtures: FloorFixture[];
  tables: TableAvailability[];
  /** Zauzeća koja su u toku ili počinju uskoro. */
  reservations: StaffReservation[];
  /** Potvrđene, a gost još nije stigao; počele su ili počinju u naredna 2 sata. */
  upcoming: StaffReservation[];
  orders: Order[];
  menu: MenuCategory[];
}

export interface CloseOrderRequest {
  paymentMethod: PaymentMethod;
  discountPercent: number;
  /** Server odbija naplatu ako je iznos u međuvremenu promenjen. */
  expectedTotalRsd: number;
}

export interface SplitPayRequest {
  items: { orderItemId: string; quantity: number }[];
  paymentMethod: PaymentMethod;
  discountPercent: number;
  /** Zbir celog računa; ponovljen zahtev zato ne naplaćuje isti deo dvaput. */
  expectedOrderTotalRsd: number;
}

export interface SplitPayResult {
  paid: Order;
  /** Ostatak na stolu; null kada je sve naplaćeno. */
  remaining: Order | null;
}

export type PaymentTotals = Record<PaymentMethod, number>;

export interface StaffSales {
  userId: string;
  name: string;
  /** Računi koje je naplatio. */
  revenueRsd: number;
  paidOrders: number;
  payments: PaymentTotals;
  openedOrders: number;
}

export interface ItemSales {
  menuItemId: string;
  name: string;
  quantity: number;
  /** Pre popusta, koji se daje na ceo račun. */
  revenueRsd: number;
}

export interface Report {
  from: string;
  to: string;
  /** Kada počinje radni dan, "HH:mm" po vremenu lokala. */
  dayStartsAt: string;
  totals: { revenueRsd: number; paidOrders: number; averageRsd: number; discountRsd: number };
  payments: PaymentTotals;
  staff: StaffSales[];
  topItems: ItemSales[];
  reservations: {
    confirmed: number;
    seated: number;
    walkIn: number;
    noShow: number;
    cancelled: number;
  };
  /** Nenaplaćeno u ovom trenutku; ne ulazi u promet. */
  openOrders: { count: number; totalRsd: number };
}
