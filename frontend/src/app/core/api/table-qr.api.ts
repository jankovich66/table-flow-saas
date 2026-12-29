import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ScannedTable, TableCheckIn, TableQr } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class TableQrApi {
  private readonly http = inject(HttpClient);
  private readonly guestUrl = `${environment.apiUrl}/table-qr`;
  private readonly adminUrl = `${environment.apiUrl}/restaurants/my/table-qr`;

  /** Gost: koji je sto skenirao. */
  scan(token: string): Observable<ScannedTable> {
    return this.http.get<ScannedTable>(`${this.guestUrl}/${encodeURIComponent(token)}`);
  }

  /** Gost: kodom rezervacije potvrđuje da je stigao. */
  checkIn(token: string, code: string): Observable<TableCheckIn> {
    return this.http.post<TableCheckIn>(`${this.guestUrl}/${encodeURIComponent(token)}/check-in`, {
      code,
    });
  }

  /** Samo za ADMIN. */
  list(): Observable<TableQr[]> {
    return this.http.get<TableQr[]>(this.adminUrl);
  }

  /** Samo za ADMIN; stara nalepnica prestaje da važi. */
  regenerate(tableId: string): Observable<TableQr> {
    return this.http.post<TableQr>(`${this.adminUrl}/${tableId}/regenerate`, {});
  }
}
