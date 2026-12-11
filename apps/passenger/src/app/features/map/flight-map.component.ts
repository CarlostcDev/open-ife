import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject, signal, viewChild } from '@angular/core';
import type { GeoJSONSource, Map } from 'maplibre-gl';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { routeFeatures, worldStyle } from './map-style';

@Component({
  selector: 'ife-flight-map',
  templateUrl: './flight-map.component.html',
  styleUrl: './flight-map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlightMapComponent {
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly globe = signal(false);
  protected readonly ready = signal(false);
  protected readonly unavailable = signal(false);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly destroy = inject(DestroyRef);
  private map?: Map;
  private initialized = false;

  constructor() {
    afterNextRender(() => { void this.createMap(); });
    effect(() => {
      const current = this.data.flight();
      if (!current || !this.ready()) return;
      const source = this.map?.getSource<GeoJSONSource>('flight');
      source?.setData(routeFeatures(current.flight, current.telemetry?.headingDegrees));
      if (!this.initialized) {
        this.initialized = true;
        this.map?.setCenter(current.flight.coordinates ?? current.flight.originCoordinates);
      }
    });
    this.destroy.onDestroy(() => this.map?.remove());
  }

  protected toggleProjection(): void {
    this.globe.update((value) => !value);
    this.map?.setProjection({ type: this.globe() ? 'globe' : 'mercator' });
    if (this.globe() && (this.map?.getZoom() ?? 0) > 3) this.map?.setZoom(2.4);
  }

  protected center(): void {
    const current = this.data.flight()?.flight;
    if (current) this.map?.flyTo({ center: current.coordinates ?? current.originCoordinates, essential: false });
  }

  private async createMap(): Promise<void> {
    try {
      const lib = await import('maplibre-gl');
      if (this.destroy.destroyed) return;
      lib.setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);
      this.map = new lib.Map({
        container: this.container().nativeElement,
        style: worldStyle, center: [-17, 53], zoom: 2.4,
        attributionControl: false, renderWorldCopies: false,
      });
      this.map.addControl(new lib.NavigationControl({ showCompass: false }), 'bottom-right');
      this.map.addControl(new lib.AttributionControl({ compact: true, customAttribution: 'Natural Earth' }), 'bottom-left');
      this.map.on('load', () => { this.ready.set(true); this.unavailable.set(false); });
      this.map.on('error', () => { if (!this.ready()) this.unavailable.set(true); });
    } catch { this.unavailable.set(true); }
  }
}
