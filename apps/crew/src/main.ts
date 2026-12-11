import { provideRouter } from '@angular/router';
import { bootstrapOpenIfe } from '../../../packages/ui/src/bootstrap';
import { Shell } from './shell';

void bootstrapOpenIfe(Shell, 'crew', {
  providers: [provideRouter([
    { path: '', loadComponent: () => import('./app/crew-console.component').then((module) => module.CrewConsoleComponent) },
    { path: '**', redirectTo: '' },
  ])],
});
