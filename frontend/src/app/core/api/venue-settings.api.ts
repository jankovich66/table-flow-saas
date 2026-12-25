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
}
