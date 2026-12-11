import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { StyleSpecification } from 'maplibre-gl';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FlightResponse } from '../../../../../../packages/contracts/src/index';
import world from 'world-atlas/countries-110m.json';

type Point = [number, number];
type Flight = FlightResponse['flight'];

const topology = world as unknown as Topology<{ countries: GeometryCollection }>;
const land = feature(topology, topology.objects.countries);
const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
const radians = Math.PI / 180;
export const worldStyle: StyleSpecification = {
  version: 8,
  sky: {
    'sky-color': '#101114',
    'horizon-color': '#666962',
    'fog-color': '#363931',
    'sky-horizon-blend': 0.55,
    'horizon-fog-blend': 0.75,
    'fog-ground-blend': 0.68,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.72, 4, 0],
  },
  sources: {
    land: { type: 'geojson', data: land },
    flight: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'ocean', type: 'background', paint: { 'background-color': '#242622' } },
    { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#42514a' } },
    {
      id: 'borders', type: 'line', source: 'land',
      paint: { 'line-color': '#f6f6f3', 'line-width': 0.7, 'line-opacity': 0.18 },
    },
    {
      id: 'route-shadow', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#101114', 'line-width': 6, 'line-opacity': 0.9 },
    },
    {
      id: 'route', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#d9ff22', 'line-width': 3 },
    },
    {
      id: 'airports', type: 'circle', source: 'flight', filter: ['==', ['get', 'kind'], 'airport'],
      paint: {
        'circle-radius': 5.5, 'circle-color': '#d9ff22',
        'circle-stroke-width': 2, 'circle-stroke-color': '#101114',
      },
    },
  ],
};

export function routeFeatures(flight: Flight): FeatureCollection {
  const { originCoordinates, destinationCoordinates } = flight;
  return {
    type: 'FeatureCollection',
    features: [
      make({ type: 'MultiLineString', coordinates: splitArc(arc(originCoordinates, destinationCoordinates)) }, 'route'),
      make({ type: 'Point', coordinates: originCoordinates }, 'airport'),
      make({ type: 'Point', coordinates: destinationCoordinates }, 'airport'),
    ],
  };
}

export function routeBounds(flight: Flight): [Point, Point] {
  const points = arc(flight.originCoordinates, flight.destinationCoordinates);
  const reference = flight.originCoordinates[0];
  if (flight.coordinates) points.push(flight.coordinates);
  const longitudes = points.map(([longitude]) => longitude + 360 * Math.round((reference - longitude) / 360));
  const latitudes = points.map(([, latitude]) => latitude);
  const mercatorLatitude = (latitude: number) => Math.max(-85, Math.min(85, latitude));
  return [
    [Math.min(...longitudes), mercatorLatitude(Math.min(...latitudes))],
    [Math.max(...longitudes), mercatorLatitude(Math.max(...latitudes))],
  ];
}

function make(geometry: Geometry, kind: string): Feature {
  return { type: 'Feature', geometry, properties: { kind } };
}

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
      const span = shifted - previous[0];
      const ratio = span === 0 ? 0 : (boundary - previous[0]) / span;
      const latitude = previous[1] + ratio * (point[1] - previous[1]);
      segments.push([...segment, [boundary, latitude]]);
      segment = [[-boundary, latitude]];
    }
    segment.push(point);
  }
  if (segment.length >= 2) segments.push(segment);
  return segments;
}
