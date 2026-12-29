import { TableStatus } from '../reservations/table-status';

export const TABLE_STATUS_CHANGED = 'tableStatusChanged';

export type TableStatusChangeReason =
  | 'HOLD'
  | 'CONFIRM'
  | 'WALK_IN'
  | 'SEATED'
  | 'EXTENDED'
  | 'COMPLETED'
  | 'NO_SHOW'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'TRANSFERRED'
  | 'POS_OPENED'
  | 'POS_CLOSED';

/**
 * Javni događaj: namerno bez podataka o gostu i ID-ja rezervacije, jer je ID
 * dovoljan za potvrdu ili otkazivanje.
 */
export interface TableStatusChangedEvent {
  restaurantId: string;
  tableId: string;
  status: TableStatus;
  /** Status važi za termin od startTime do endTime. */
  startTime: string;
  endTime: string;
  occupiedUntil: string | null;
  expiresAt: string | null;
  reason: TableStatusChangeReason;
}
