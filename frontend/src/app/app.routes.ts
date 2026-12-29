import { Routes } from '@angular/router';
import { unsavedChangesGuard } from './core/unsaved-changes.guard';
import { adminGuard, guestGuard, posGuard, staffGuard } from './core/auth/staff.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Lokali | Table Flow',
    loadComponent: () =>
      import('./features/restaurant-list/restaurant-list.page').then((m) => m.RestaurantListPage),
  },
  {
    path: 'restaurants/:slug',
    title: 'Plan sale | Table Flow',
    loadComponent: () =>
      import('./features/floor-plan/floor-plan.page').then((m) => m.FloorPlanPage),
  },
  {
    path: 'reservations/manage/:token',
    title: 'Moja rezervacija | Table Flow',
    loadComponent: () =>
      import('./features/manage-reservation/manage-reservation.page').then(
        (m) => m.ManageReservationPage,
      ),
  },
  {
    // Kratko, da QR kod na nalepnici ima što krupnija polja.
    path: 't/:token',
    title: 'Potvrda dolaska | Table Flow',
    loadComponent: () =>
      import('./features/table-check-in/table-check-in.page').then((m) => m.TableCheckInPage),
  },
  {
    path: 'login',
    title: 'Prijava za osoblje | Table Flow',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    title: 'Otvori lokal | Table Flow',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'staff/dashboard',
    title: 'Konobar panel | Table Flow',
    canActivate: [staffGuard],
    loadComponent: () =>
      import('./features/staff-dashboard/staff-dashboard.page').then((m) => m.StaffDashboardPage),
  },
  {
    path: 'pos',
    title: 'POS Kasa | Table Flow',
    canActivate: [posGuard],
    loadComponent: () => import('./features/pos/pos.page').then((m) => m.PosPage),
  },
  {
    path: 'admin/floor-editor',
    title: 'Uređivanje sale | Table Flow',
    canActivate: [adminGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/floor-editor/floor-editor.page').then((m) => m.FloorEditorPage),
  },
  {
    path: 'admin/settings',
    title: 'Podešavanja | Table Flow',
    canActivate: [adminGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/venue-settings/venue-settings.page').then((m) => m.VenueSettingsPage),
  },
  {
    path: 'admin/qr',
    title: 'QR nalepnice | Table Flow',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/table-qr/table-qr.page').then((m) => m.TableQrPage),
  },
  {
    path: 'admin/menu',
    title: 'Cenovnik | Table Flow',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/menu/menu.page').then((m) => m.MenuPage),
  },
  {
    path: 'admin/reports',
    title: 'Izveštaji / Pazar | Table Flow',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/reports/reports.page').then((m) => m.ReportsPage),
  },
  {
    path: 'admin/staff',
    title: 'Tim | Table Flow',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/team/team.page').then((m) => m.TeamPage),
  },
  { path: '**', redirectTo: '' },
];
