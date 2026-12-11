import { provideRouter } from '@angular/router';
import { bootstrapOpenIfe } from '../../../packages/ui/src/bootstrap';
import { Shell } from './shell';

void bootstrapOpenIfe(Shell, 'admin', {
  providers: [provideRouter([
    { path: '', loadComponent: () => import('./app/administration-console.component').then((module) => module.AdministrationConsoleComponent) },
    { path: '**', redirectTo: '' },
  ])],
});
