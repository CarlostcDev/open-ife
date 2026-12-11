import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { StyleSpecification } from 'maplibre-gl';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FlightResponse } from '../../../../../../packages/contracts/src/index';
import world from 'world-atlas/countries-110m.json';

const topology = world as unknown as Topology<{ countries: GeometryCollection }>;
const land = feature(topology, topology.objects.countries);
const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };

export const worldStyle: StyleSpecification = {
  version: 8,
  sources: {
    land: { type: 'geojson', data: land, attribution: 'Natural Earth' },
    flight: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'ocean', type: 'background', paint: { 'background-color': '#0a2537' } },
    { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#254857' } },
    { id: 'borders', type: 'line', source: 'land', paint: { 'line-color': '#446573', 'line-width': 0.6 } },
    { id: 'route', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'route'], paint: { 'line-color': '#92e7e5', 'line-width': 2, 'line-dasharray': [2, 1] } },
    { id: 'airports', type: 'circle', source: 'flight', filter: ['==', ['get', 'kind'], 'airport'], paint: { 'circle-radius': 5, 'circle-color': '#0a2537', 'circle-stroke-width': 2, 'circle-stroke-color': '#c5f3f5' } },
    { id: 'aircraft', type: 'circle', source: 'flight', filter: ['==', ['get', 'kind'], 'aircraft'], paint: { 'circle-radius': 7, 'circle-color': '#c3ffea', 'circle-stroke-width': 3, 'circle-stroke-color': '#0c554d' } },
    { id: 'heading', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'heading'], paint: { 'line-color': '#c3ffea', 'line-width': 2 } },
  ],
};

export function routeFeatures(flight: FlightResponse['flight'], heading?: number): FeatureCollection {
  const { originCoordinates, destinationCoordinates, coordinates } = flight;
  const line = arc(originCoordinates, destinationCoordinates);
  const items: Feature[] = [
    make({ type: 'MultiLineString', coordinates: splitArc(line) }, 'route'),
    make({ type: 'Point', coordinates: originCoordinates }, 'airport'),
    make({ type: 'Point', coordinates: destinationCoordinates }, 'airport'),
  ];
  if (coordinates) {
    items.push(make({ type: 'Point', coordinates }, 'aircraft'));
    if (heading !== undefined) items.push(make({ type: 'LineString', coordinates: [coordinates, offset(coordinates, heading)] }, 'heading'));
  }
  return { type: 'FeatureCollection', features: items };
}

function make(geometry: Geometry, kind: string): Feature {
  return { type: 'Feature', geometry, properties: { kind } };
}

type Point = [number, number];
const radians = Math.PI / 180;
function arc(a: Point, b: Point): Point[] {
  const unit = ([longitude, latitude]: Point) => [
    Math.cos(latitude * radians) * Math.cos(longitude * radians),
    Math.cos(latitude * radians) * Math.sin(longitude * radians),
    Math.sin(latitude * radians),
  ] as const;
  const u = unit(a), v = unit(b);
  const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
  if (Math.sin(angle) < 1e-8) return [a, b];
  return Array.from({ length: 65 }, (_, index): Point => {
    const portion = index / 64;
    const c = Math.sin((1 - portion) * angle), d = Math.sin(portion * angle);
    const x = c * u[0] + d * v[0], y = c * u[1] + d * v[1], z = c * u[2] + d * v[2];
    return [Math.atan2(y, x) / radians, Math.atan2(z, Math.hypot(x, y)) / radians];
  });
}

function splitArc(points: Point[]): Point[][] {
  const segments: Point[][] = [];
  let segment: Point[] = [];
  for (const point of points) {
    const previous = segment.at(-1);
    if (previous && Math.abs(previous[0] - point[0]) > 180) {
      const boundary = previous[0] > 0 ? 180 : -180;
      const shifted = point[0] + 2 * boundary;
      const ratio = (boundary - previous[0]) / (shifted - previous[0]);
      const latitude = previous[1] + ratio * (point[1] - previous[1]);
      segments.push([...segment, [boundary, latitude]]);
      segment = [[-boundary, latitude]];
    }
    segment.push(point);
  }
  if (segment.length >= 2) segments.push(segment);
  return segments;
}

function offset([longitude, latitude]: Point, heading: number): Point {
  const distance = 0.035;
  const lat = latitude * radians, angle = heading * radians;
  const endLat = Math.asin(Math.sin(lat) * Math.cos(distance) + Math.cos(lat) * Math.sin(distance) * Math.cos(angle));
  const delta = Math.atan2(Math.sin(angle) * Math.sin(distance) * Math.cos(lat), Math.cos(distance) - Math.sin(lat) * Math.sin(endLat));
  return [(longitude + delta / radians + 540) % 360 - 180, endLat / radians];
}
