import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { AssistantPanelComponent } from '../assistant/assistant-panel.component';

@Component({
  selector: 'ife-home',
  imports: [RouterLink, AssistantPanelComponent, IfeIcon],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly services = [
    { url: '/cinema', icon: 'film', es: 'Entretenimiento', en: 'Entertainment', detailEs: 'Películas para el trayecto', detailEn: 'Films for the flight' },
    { url: '/menu', icon: 'utensils', es: 'Carta a bordo', en: 'Cabin menu', detailEs: 'Comida y bebida en tu asiento', detailEn: 'Food and drinks at your seat' },
    { url: '/connect', icon: 'chat', es: 'Conecta', en: 'Connect', detailEs: 'Mensajes y llamadas entre asientos', detailEn: 'Messages and calls between seats' },
  ] as const;
}
