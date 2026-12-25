import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Restaurant, RestaurantAvailability } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class RestaurantsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/restaurants`;

  list(): Observable<Restaurant[]> {
    return this.http.get<Restaurant[]>(this.url);
  }

  /** Bez trajanja važi podrazumevano trajanje rezervacije tog restorana. */
  availability(
    slug: string,
    dateTime: string,
    durationMinutes?: number,
  ): Observable<RestaurantAvailability> {
    return this.http.get<RestaurantAvailability>(
      `${this.url}/${encodeURIComponent(slug)}/availability`,
      { params: { dateTime, ...(durationMinutes && { durationMinutes }) } },
    );
  }
}
