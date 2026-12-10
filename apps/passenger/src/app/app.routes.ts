import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'OpenIFE · Aether',
    loadComponent: () => import('./features/dashboard/passenger-dashboard.component').then((component) => component.PassengerDashboardComponent),
  },
  { path: '**', redirectTo: '' },
];
