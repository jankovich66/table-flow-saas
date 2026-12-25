import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { NewAccount, StaffMember } from '../models/api.models';

/** Samo za ADMIN; restoran se određuje iz prijave. */
@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/restaurants/my/staff`;

  list(): Observable<StaffMember[]> {
    return this.http.get<StaffMember[]>(this.url);
  }

  create(account: NewAccount): Observable<StaffMember> {
    return this.http.post<StaffMember>(this.url, account);
  }

  setActive(id: string, active: boolean): Observable<StaffMember> {
    return this.http.patch<StaffMember>(`${this.url}/${id}`, { active });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
