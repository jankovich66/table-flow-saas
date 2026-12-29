import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ConfirmedReservation,
  ConfirmRequest,
  HoldRequest,
  ManagedReservation,
  Reservation,
  StaffReservation,
  WalkInRequest,
} from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class ReservationsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/reservations`;

  hold(request: HoldRequest): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/hold`, request);
  }

  confirm(id: string, request: ConfirmRequest): Observable<ConfirmedReservation> {
    return this.http.post<ConfirmedReservation>(`${this.url}/${id}/confirm`, request);
  }

  /** Gost odustaje od zaključanog stola. */
  release(id: string): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/${id}/release`, {});
  }

  /** Gost gleda svoju rezervaciju preko tajnog linka. */
  managed(token: string): Observable<ManagedReservation> {
    return this.http.get<ManagedReservation>(`${this.url}/manage/${encodeURIComponent(token)}`);
  }

  cancelManaged(token: string): Observable<ManagedReservation> {
    return this.http.post<ManagedReservation>(
      `${this.url}/manage/${encodeURIComponent(token)}/cancel`,
      {},
    );
  }

  /** Samo za osoblje; restoran se određuje iz prijave. */
  listForDay(date: string): Observable<StaffReservation[]> {
    return this.http.get<StaffReservation[]>(this.url, { params: { date } });
  }

  /** Samo za osoblje: rezervacija po kodu koji je gost rekao. */
  findByCode(code: string): Observable<StaffReservation> {
    return this.http.post<StaffReservation>(`${this.url}/find-by-code`, { code });
  }

  /** Samo za osoblje. */
  walkIn(request: WalkInRequest): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/walk-in`, request);
  }

  /** Samo za osoblje. */
  setStatus(
    id: string,
    status: 'SEATED' | 'NO_SHOW' | 'COMPLETED' | 'CANCELLED',
  ): Observable<Reservation> {
    return this.http.patch<Reservation>(`${this.url}/${id}/status`, { status });
  }

  /** Samo za osoblje: seli potvrđenu rezervaciju, termin ostaje isti. */
  reassignTable(id: string, tableId: string): Observable<Reservation> {
    return this.http.patch<Reservation>(`${this.url}/${id}/reassign-table`, { tableId });
  }

  /** Samo za osoblje. */
  extend(id: string, minutes: 30 | 60): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/${id}/extend`, { minutes });
  }
}
