import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DecimalPipe, SlicePipe } from '@angular/common';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { FlightMapComponent } from './flight-map.component';

@Component({
  selector: 'ife-flight-page',
  imports: [DecimalPipe, SlicePipe, FlightMapComponent],
  templateUrl: './flight-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlightPageComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly notice = signal('');

  protected async advance(): Promise<void> {
    try { await this.data.advance(); this.notice.set(''); }
    catch { this.notice.set(this.prefs.text('Simulador no disponible.', 'Simulator unavailable.')); }
  }
}
