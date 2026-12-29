/** Oblici koje dele program i prozor u pregledaču. */

export type ServerTableStatus = 'FREE' | 'HELD' | 'RESERVED' | 'OCCUPIED';

export interface FloorTable {
  tableNumber: number;
  zoneName: string;
  capacity: number;
  status: ServerTableStatus;
  /** Početak rezervacije čiji gost još nije stigao. */
  reservedAt: string | null;
}

/** Odgovor na POST /pos-integration/sync. */
export interface SyncResult {
  serverTime: string;
  applied: boolean;
  restaurantName: string;
  unknownTables: number[];
  tables: FloorTable[];
}

export interface OpenTable {
  tableNumber: number;
  /** Kasa ne zna uvek kada je račun otvoren. */
  openedAt?: string;
}

/**
 * open: otvoren u kasi ili ručno; panel: goste je upisao konobar panel;
 * held: neko ga upravo bira na sajtu.
 */
export type TableState = 'free' | 'open' | 'panel' | 'held' | 'reserved';

export interface TableView {
  number: number;
  zone: string;
  capacity: number;
  state: TableState;
  openedAt: string | null;
  /** Zauzeo ga je konobar u prozoru, a ne kasa. */
  manual: boolean;
  reservedAt: string | null;
  /** Prethodni gosti sede, a rezervacija samo što nije. */
  late: boolean;
}

export type LinkStatus =
  | 'none'
  | 'connecting'
  | 'online'
  | 'offline'
  | 'unauthorized'
  | 'refused';

export interface Overview {
  restaurantName: string | null;
  link: {
    status: LinkStatus;
    message: string | null;
    lastSyncAt: string | null;
    baseUrl: string;
    keyHint: string | null;
  };
  source: { automatic: boolean; error: string | null };
  /** Oznake iz kase koje nisu povezane ni sa jednim stolom. */
  unknownTables: string[];
  tables: TableView[];
}
