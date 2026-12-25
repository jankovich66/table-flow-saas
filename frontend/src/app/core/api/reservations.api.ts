import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ConfirmRequest, HoldRequest, Reservation } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class ReservationsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/reservations`;

  hold(request: HoldRequest): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/hold`, request);
  }

  confirm(id: string, request: ConfirmRequest): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.url}/${id}/confirm`, request);
  }

  cancel(id: string): Observable<Reservation> {
    return this.http.patch<Reservation>(`${this.url}/${id}/status`, { status: 'CANCELLED' });
  }
}
