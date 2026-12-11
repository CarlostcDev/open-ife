import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ConsoleHeader } from '../../../../packages/ui/src/console-header';
import { IfeIcon } from '../../../../packages/ui/src/icon';
import { OperationsBoard } from '../../../../packages/ui/src/operations-board';
import { FleetEditor, Resource } from './fleet-editor';

@Component({
  selector: 'ife-administration-console',
  imports: [ConsoleHeader, FleetEditor, IfeIcon, OperationsBoard],
  templateUrl: './administration-console.component.html',
  styleUrl: './administration-console.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdministrationConsoleComponent {
  protected readonly tab = signal<Resource | 'operations'>('flights');
  protected readonly sections = [
    { key: 'flights', name: 'Vuelos', icon: 'plane' },
    { key: 'catalog', name: 'Catálogo', icon: 'film' },
    { key: 'menu', name: 'Carta', icon: 'utensils' },
    { key: 'operations', name: 'Actividad', icon: 'activity' },
  ] as const;
}
