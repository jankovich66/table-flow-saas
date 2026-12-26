import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MenuCategory, MenuItem, MenuItemChanges, NewMenuItem } from '../models/api.models';

/** Lokal se određuje iz prijave; izmene su samo za ADMIN. */
@Injectable({ providedIn: 'root' })
export class MenuApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu/my`;

  get(): Observable<MenuCategory[]> {
    return this.http.get<MenuCategory[]>(this.url);
  }

  createCategory(name: string): Observable<MenuCategory> {
    return this.http.post<MenuCategory>(`${this.url}/categories`, { name });
  }

  renameCategory(id: string, name: string): Observable<MenuCategory> {
    return this.http.patch<MenuCategory>(`${this.url}/categories/${id}`, { name });
  }

  reorderCategories(ids: string[]): Observable<void> {
    return this.http.put<void>(`${this.url}/categories/order`, { ids });
  }

  removeCategory(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/categories/${id}`);
  }

  createItem(item: NewMenuItem): Observable<MenuItem> {
    return this.http.post<MenuItem>(`${this.url}/items`, item);
  }

  updateItem(id: string, changes: MenuItemChanges): Observable<MenuItem> {
    return this.http.patch<MenuItem>(`${this.url}/items/${id}`, changes);
  }

  removeItem(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/items/${id}`);
  }
}
