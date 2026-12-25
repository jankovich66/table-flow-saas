import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LayoutZone, SaveLayoutRequest } from '../models/api.models';

/** Samo za ADMIN; restoran se određuje iz prijave. */
@Injectable({ providedIn: 'root' })
export class FloorLayoutApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/restaurants/my`;

  load(): Observable<LayoutZone[]> {
    return this.http.get<LayoutZone[]>(`${this.url}/layout`);
  }

  save(zoneId: string, request: SaveLayoutRequest): Observable<LayoutZone> {
    return this.http.put<LayoutZone>(`${this.url}/zones/${zoneId}/layout`, request);
  }

  createZone(name: string): Observable<LayoutZone> {
    return this.http.post<LayoutZone>(`${this.url}/zones`, { name });
  }

  deleteZone(zoneId: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/zones/${zoneId}`);
  }
}
