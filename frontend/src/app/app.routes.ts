import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Restorani | Table Flow',
    loadComponent: () =>
      import('./features/restaurant-list/restaurant-list.page').then((m) => m.RestaurantListPage),
  },
  {
    path: 'restaurants/:slug',
    title: 'Plan sale | Table Flow',
    loadComponent: () =>
      import('./features/floor-plan/floor-plan.page').then((m) => m.FloorPlanPage),
  },
  { path: '**', redirectTo: '' },
];
