import { Routes } from '@angular/router';

export const routes: Routes = [{
  path: '',
  loadComponent: () => import('./features/dashboard/passenger-dashboard.component').then((module) => module.PassengerDashboardComponent),
  children: [
    { path: '', title: 'OpenIFE · Aether', loadComponent: () => import('./features/home/home.component').then((module) => module.HomeComponent) },
    { path: 'cinema', title: 'OpenIFE · Cinema', loadComponent: () => import('./features/cinema/cinema.component').then((module) => module.CinemaComponent) },
    { path: 'flight', title: 'OpenIFE · Flight', loadComponent: () => import('./features/map/flight-page.component').then((module) => module.FlightPageComponent) },
    { path: 'menu', title: 'OpenIFE · Menu', loadComponent: () => import('./features/service/menu.component').then((module) => module.MenuComponent) },
    { path: 'connect', title: 'OpenIFE · Connect', loadComponent: () => import('./features/connect/connect.component').then((module) => module.ConnectComponent) },
    { path: '**', redirectTo: '' },
  ],
}];
