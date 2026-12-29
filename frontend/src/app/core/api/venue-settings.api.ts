import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UpdateVenueRequest, VenueSettings } from '../models/api.models';

/** Samo za ADMIN; lokal se određuje iz prijave. */
@Injectable({ providedIn: 'root' })
export class VenueSettingsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/restaurants/my`;

  get(): Observable<VenueSettings> {
    return this.http.get<VenueSettings>(this.url);
  }

  update(changes: UpdateVenueRequest): Observable<VenueSettings> {
    return this.http.patch<VenueSettings>(this.url, changes);
  }

  /** Nov ključ za postojeću kasu; stari odmah prestaje da važi. */
  createPosKey(): Observable<{ key: string }> {
    return this.http.post<{ key: string }>(`${this.url}/external-pos-key`, {});
  }

  revokePosKey(): Observable<void> {
    return this.http.delete<void>(`${this.url}/external-pos-key`);
  }
}
