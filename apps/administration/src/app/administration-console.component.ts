import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { OpenIfeApi } from '../../../../packages/ui/src/api';
import { OperationsBoard } from '../../../../packages/ui/src/operations-board';
import { FleetEditor, Resource } from './fleet-editor';

@Component({
  selector: 'ife-administration-console',
  imports: [FleetEditor, OperationsBoard],
  templateUrl: './administration-console.component.html',
  styleUrl: './administration-console.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdministrationConsoleComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly tab = signal<Resource | 'operations'>('flights');
}
