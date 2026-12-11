import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { OperationsBoard } from '../../../../packages/ui/src/operations-board';
import { OpenIfeApi } from '../../../../packages/ui/src/api';

@Component({
  selector: 'ife-crew-console',
  imports: [OperationsBoard],
  templateUrl: './crew-console.component.html',
  styleUrl: './crew-console.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CrewConsoleComponent {
  protected readonly api = inject(OpenIfeApi);
}
