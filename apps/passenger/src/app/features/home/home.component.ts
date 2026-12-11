import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { AssistantPanelComponent } from '../assistant/assistant-panel.component';

@Component({
  selector: 'ife-home',
  imports: [RouterLink, AssistantPanelComponent],
  templateUrl: './home.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
}
