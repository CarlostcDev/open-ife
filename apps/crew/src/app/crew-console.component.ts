import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ConsoleHeader } from '../../../../packages/ui/src/console-header';
import { OperationsBoard } from '../../../../packages/ui/src/operations-board';

@Component({
  selector: 'ife-crew-console',
  imports: [ConsoleHeader, OperationsBoard],
  templateUrl: './crew-console.component.html',
  styleUrl: './crew-console.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CrewConsoleComponent {}
