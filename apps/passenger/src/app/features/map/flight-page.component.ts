import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SlicePipe } from '@angular/common';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { FlightMapComponent } from './flight-map.component';

@Component({
  selector: 'ife-flight-page',
  imports: [SlicePipe, FlightMapComponent],
  templateUrl: './flight-page.component.html',
  styleUrl: './flight-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlightPageComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly notice = signal('');
  protected readonly numbers = computed(() => {
    const locale = this.prefs.text('es-ES', 'en-US');
    return {
      integer: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
      coordinate: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    };
  });

  protected position([longitude, latitude]: readonly [number, number]): string {
    const format = this.numbers().coordinate;
    const west = this.prefs.text('O', 'W');
    return `${format.format(Math.abs(latitude))}° ${latitude < 0 ? 'S' : 'N'} · ${format.format(Math.abs(longitude))}° ${longitude < 0 ? west : 'E'}`;
  }

  protected async advance(): Promise<void> {
    try { await this.data.advance(); this.notice.set(''); }
    catch { this.notice.set(this.prefs.text('Simulador no disponible.', 'Simulator unavailable.')); }
  }
}
