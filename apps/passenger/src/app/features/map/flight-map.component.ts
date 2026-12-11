import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import type { GeoJSONSource, Map, Marker } from 'maplibre-gl';
import type { FlightResponse } from '../../../../../../packages/contracts/src/index';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { earthLayer, earthSource, useAtlas } from './earth-atlas';
import { routeBounds, routeFeatures, worldStyle } from './map-style';

type MapLibre = typeof import('maplibre-gl');

@Component({
  selector: 'ife-flight-map',
  templateUrl: './flight-map.component.html',
  styleUrl: './flight-map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class FlightMapComponent {
  readonly preview = input(false);
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly globe = signal(false);
  protected readonly ready = signal(false);
  protected readonly unavailable = signal(false);
  protected readonly satellite = signal(false);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly destroy = inject(DestroyRef);
  private map?: Map;
  private lib?: MapLibre;
  private airportLabels: Marker[] = [];
  private aircraft?: Marker;
  private fitFlight?: string;
  private releaseAtlas?: () => void;

  constructor() {
    afterNextRender(() => { void this.createMap(); });
    effect(() => {
      if (!this.preview() && this.ready()) {
        this.map?.getCanvas().setAttribute('aria-label', this.prefs.text('Mapa interactivo del vuelo', 'Interactive flight map'));
      }
    });
    effect(() => {
      const current = this.data.flight();
      if (!current || !this.ready()) return;
      this.map?.getSource<GeoJSONSource>('flight')?.setData(routeFeatures(current.flight));
      if (this.fitFlight !== current.flight.id) {
        this.fitFlight = current.flight.id;
        if (this.preview()) {
          this.frameGlobe(current.flight.coordinates ?? current.flight.originCoordinates);
        } else {
          this.setAirports(current.flight);
          this.fit(current.flight, 0);
        }
      }
      this.setAircraft(current);
    });
    this.destroy.onDestroy(() => {
      this.aircraft?.remove();
      for (const marker of this.airportLabels) marker.remove();
      this.map?.remove();
      this.releaseAtlas?.();
    });
  }

  protected toggleProjection(): void {
    this.globe.update((value) => !value);
    this.map?.setProjection({ type: this.globe() ? 'globe' : 'mercator' });
    if (this.globe()) {
      const flight = this.data.flight()?.flight;
      this.frameGlobe(flight?.coordinates ?? flight?.originCoordinates ?? [0, 28]);
    } else {
      this.center();
    }
  }

  protected center(): void {
    const current = this.data.flight()?.flight;
    if (current) this.fit(current, this.duration());
  }

  protected world(): void {
    if (this.globe()) {
      this.frameGlobe([0, 20], this.duration());
    } else {
      this.map?.easeTo({ center: [0, 20], zoom: .65, duration: this.duration() });
    }
  }

  protected zoom(change: number): void {
    if (this.map) this.map.zoomTo(this.map.getZoom() + change, { duration: this.duration() });
  }

  private fit(flight: FlightResponse['flight'], duration: number): void {
    this.map?.fitBounds(routeBounds(flight), { padding: 48, maxZoom: this.globe() ? 3.2 : 3.7, duration });
  }

  private frameGlobe(center: [number, number], duration = 0): void {
    const canvas = this.container().nativeElement;
    const diameter = Math.min(canvas.clientHeight, canvas.clientWidth) * (this.preview() ? 1.13 : 1.08);
    const latitudeScale = Math.max(.18, Math.cos(center[1] * Math.PI / 180));
    const zoom = Math.min(2.5, Math.max(-1.5, Math.log2(Math.max(32, diameter) * Math.PI * latitudeScale / 512)));
    if (duration > 0) this.map?.easeTo({ center, zoom, duration });
    else this.map?.jumpTo({ center, zoom });
  }

  private duration(): number {
    return this.prefs.value().reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 550;
  }

  private setAirports(flight: FlightResponse['flight']): void {
    const { lib, map } = this;
    if (!lib || !map) return;
    for (const label of this.airportLabels) label.remove();
    this.airportLabels = [
      { code: flight.originCode, position: flight.originCoordinates },
      { code: flight.destinationCode, position: flight.destinationCoordinates },
    ].map(({ code, position }) => {
      const label = document.createElement('span');
      label.className = 'map-airport-label';
      label.setAttribute('aria-hidden', 'true');
      label.textContent = code;
      return new lib.Marker({ element: label, anchor: 'top', offset: [0, 12] }).setLngLat(position).addTo(map);
    });
  }

  private setAircraft(response: FlightResponse): void {
    const { lib, map } = this;
    const location = response.flight.coordinates;
    if (!lib || !map || !location) {
      this.aircraft?.remove();
      this.aircraft = undefined;
      return;
    }
    if (!this.aircraft) {
      const pin = document.createElement('span');
      pin.className = 'map-aircraft';
      pin.setAttribute('aria-hidden', 'true');
      this.aircraft = new lib.Marker({ element: pin, rotationAlignment: 'map' }).setLngLat(location).addTo(map);
    }
    this.aircraft.setLngLat(location).setRotation(response.telemetry?.headingDegrees ?? 0);
  }

  private async createMap(): Promise<void> {
    try {
      const lib = await import('maplibre-gl');
      if (this.destroy.destroyed) return;
      this.lib = lib;
      lib.setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);
      const preview = this.preview();
      this.globe.set(preview);
      const map = new lib.Map({
        container: this.container().nativeElement,
        style: preview ? { ...worldStyle, projection: { type: 'globe' } } : worldStyle,
        center: preview ? [0, 28] : [-17, 47], zoom: preview ? .6 : 2,
        minZoom: -1.5, maxZoom: 6, maxPitch: 0,
        attributionControl: false, renderWorldCopies: !preview, interactive: !preview,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
        scrollZoom: false,
        locale: { 'Map.Title': this.prefs.text('Mapa interactivo del vuelo', 'Interactive flight map') },
      });
      this.map = map;
      map.touchZoomRotate.disableRotation();
      map.on('load', () => {
        if (preview) this.frameGlobe(map.getCenter().toArray());
        this.ready.set(true);
        this.unavailable.set(false);
        void this.addImagery(lib, map);
      });
      if (preview) map.on('resize', () => this.frameGlobe(map.getCenter().toArray()));
      map.on('error', () => { if (!this.ready()) this.unavailable.set(true); });
    } catch { this.unavailable.set(true); }
  }

  private async addImagery(lib: MapLibre, map: Map): Promise<void> {
    const atlas = useAtlas(lib);
    this.releaseAtlas = atlas.release;
    try {
      await atlas.ready;
      if (this.destroy.destroyed) return;
      map.addSource('earth', earthSource);
      map.addLayer(earthLayer, 'borders');
      this.satellite.set(true);
    } catch { this.satellite.set(false); }
  }
}
