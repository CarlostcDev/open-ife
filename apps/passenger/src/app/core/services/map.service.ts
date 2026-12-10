import { Injectable } from '@angular/core';
import { Map as MapLibreMap, setWorkerUrl, type Map } from 'maplibre-gl';

@Injectable({ providedIn: 'root' })
export class MapService {
  create(container: HTMLElement, coordinates: readonly [number, number]): Map {
    setWorkerUrl('https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl-csp-worker.js');
    return new MapLibreMap({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [coordinates[0], coordinates[1]],
      zoom: 3.4,
      attributionControl: false,
      pitch: 36,
      bearing: -18,
    });
  }
}
