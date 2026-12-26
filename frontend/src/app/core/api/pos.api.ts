import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CloseOrderRequest,
  Order,
  PosState,
  Report,
  SplitPayRequest,
  SplitPayResult,
} from '../models/api.models';

/** Samo za osoblje; lokal se određuje iz prijave. */
@Injectable({ providedIn: 'root' })
export class PosApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/pos`;

  state(): Observable<PosState> {
    return this.http.get<PosState>(`${this.url}/state`);
  }

  /** Bez potvrde server odbija sto koji ima rezervaciju u naredna 2 sata. */
  open(tableId: string, acknowledgedReservationId?: string): Observable<Order> {
    return this.http.post<Order>(`${this.url}/tables/${tableId}/open-order`, {
      acknowledgedReservationId,
    });
  }

  addItem(orderId: string, menuItemId: string): Observable<Order> {
    return this.http.post<Order>(`${this.url}/orders/${orderId}/items`, { menuItemId });
  }

  updateItem(
    orderId: string,
    itemId: string,
    changes: { quantity?: number; note?: string | null },
  ): Observable<Order> {
    return this.http.patch<Order>(`${this.url}/orders/${orderId}/items/${itemId}`, changes);
  }

  removeItem(orderId: string, itemId: string): Observable<Order> {
    return this.http.delete<Order>(`${this.url}/orders/${orderId}/items/${itemId}`);
  }

  transfer(
    orderId: string,
    tableId: string,
    acknowledgedReservationId?: string,
  ): Observable<Order> {
    return this.http.post<Order>(`${this.url}/orders/${orderId}/transfer`, {
      tableId,
      acknowledgedReservationId,
    });
  }

  close(orderId: string, request: CloseOrderRequest): Observable<Order> {
    return this.http.post<Order>(`${this.url}/orders/${orderId}/close`, request);
  }

  /** Naplaćuje izabrane stavke, a ostatak ostaje na računu stola. */
  splitPay(orderId: string, request: SplitPayRequest): Observable<SplitPayResult> {
    return this.http.post<SplitPayResult>(`${this.url}/orders/${orderId}/split-pay`, request);
  }

  /** Samo za administratora; bez perioda vraća današnji radni dan. */
  report(period?: { from: string; to: string }): Observable<Report> {
    return this.http.get<Report>(`${this.url}/reports`, { params: { ...period } });
  }

  cancel(orderId: string): Observable<Order> {
    return this.http.post<Order>(`${this.url}/orders/${orderId}/cancel`, {});
  }
}
