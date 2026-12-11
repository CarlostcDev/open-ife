import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { ServiceRequestComponent } from '../service/service-request.component';
import { SettingsComponent } from '../settings/settings.component';

@Component({
  selector: 'ife-passenger-dashboard',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ServiceRequestComponent, SettingsComponent],
  templateUrl: './passenger-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PassengerDashboardComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly modal = signal<'assistance' | 'settings' | null>(null);
  protected readonly sections = [
    { url: '/', es: 'Inicio', en: 'Home', icon: '⌂' },
    { url: '/cinema', es: 'Explorar', en: 'Cinema', icon: '◈' },
    { url: '/flight', es: 'Vuelo', en: 'Flight', icon: '⌁' },
    { url: '/menu', es: 'Carta', en: 'Menu', icon: '◒' },
    { url: '/connect', es: 'Conectar', en: 'Connect', icon: '◌' },
  ] as const;
}
