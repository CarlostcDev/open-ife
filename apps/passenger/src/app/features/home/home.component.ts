import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { PreviewNavigation } from '../../../../../../packages/ui/src/preview-navigation';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { AssistantPanelComponent } from '../assistant/assistant-panel.component';
import { FlightMapComponent } from '../map/flight-map.component';

@Component({
  selector: 'ife-home',
  imports: [RouterLink, AssistantPanelComponent, IfeIcon, FlightMapComponent, PreviewNavigation],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly services = [
    { url: '/cinema', icon: 'film', es: 'Ver películas', en: 'Watch films' },
    { url: '/menu', icon: 'utensils', es: 'Pedir comida', en: 'Order food' },
    { url: '/connect', icon: 'chat', es: 'Conectar', en: 'Chat and calls' },
  ] as const;
}
