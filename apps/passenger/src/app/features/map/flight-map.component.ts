import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import { FlightStore } from '../../core/services/flight-store.service';
import { MapService } from '../../core/services/map.service';
import type { Map } from 'maplibre-gl';

@Component({
  selector: 'ife-flight-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="map-card" aria-label="Mapa de vuelo">
      <div #map class="map-canvas" [class.ready]="mapReady()"></div>
      <div class="map-fallback" [class.hidden]="mapReady()"><span class="grid"></span><span class="route"></span><span class="plane">✦</span></div>
      <div class="map-top"><span class="map-pill">EN RUTA</span><span class="map-pill muted">{{ flightStore.routeLabel() }}</span><button class="view-toggle" (click)="toggleView()">{{ is3d() ? '2D' : '3D' }}</button></div>
      <div class="map-place place-left"><strong>{{ flightStore.flight().originCode }}</strong><span>{{ flightStore.flight().origin }}</span></div>
      <div class="map-place place-right"><strong>{{ flightStore.flight().destinationCode }}</strong><span>{{ flightStore.flight().destination }}</span></div>
      <div class="map-metrics"><div><span>ALTITUD</span><strong>{{ flightStore.flight().altitude.toLocaleString('es-ES') }} m</strong></div><div><span>VELOCIDAD</span><strong>{{ flightStore.flight().speed }} km/h</strong></div><div><span>LLEGADA</span><strong>{{ flightStore.flight().arrival }}</strong></div></div>
    </section>
  `,
  styles: [':host { display: block; min-width: 0; }'],
})
export class FlightMapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('map') private readonly mapElement?: ElementRef<HTMLElement>;
  protected readonly mapReady = signal(false);
  protected readonly is3d = signal(true);
  private map?: Map;

  constructor(protected readonly flightStore: FlightStore, private readonly mapService: MapService) {}

  ngAfterViewInit(): void {
    const container = this.mapElement?.nativeElement;
    if (!container || !navigator.onLine || location.hostname === '127.0.0.1' || location.hostname === 'localhost') return;
    try {
      this.map = this.mapService.create(container, this.flightStore.flight().coordinates);
      this.map.on('load', () => this.mapReady.set(true));
      this.map.on('error', () => this.mapReady.set(false));
    } catch { this.mapReady.set(false); }
  }

  ngOnDestroy(): void { this.map?.remove(); }

  protected toggleView(): void {
    const next = !this.is3d();
    this.is3d.set(next);
    this.map?.easeTo({ pitch: next ? 36 : 0, bearing: next ? -18 : 0, duration: 500 });
  }
}
