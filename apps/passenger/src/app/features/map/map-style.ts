import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';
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
const graticule: MultiLineString = {
  type: 'MultiLineString',
  coordinates: [
    ...Array.from({ length: 12 }, (_, line) =>
      Array.from({ length: 33 }, (_, point) => [-180 + 30 * line, -80 + 5 * point]),
    ),
    ...Array.from({ length: 11 }, (_, line) =>
      Array.from({ length: 73 }, (_, point) => [-180 + 5 * point, -75 + 15 * line]),
    ),
  ],
};

export const worldStyle: StyleSpecification = {
  version: 8,
  sky: {
    'sky-color': '#151727',
    'horizon-color': '#788ba6',
    'fog-color': '#667e98',
    'sky-horizon-blend': 0.55,
    'horizon-fog-blend': 0.75,
    'fog-ground-blend': 0.68,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.86, 4, 0],
  },
  sources: {
    land: { type: 'geojson', data: land },
    grid: { type: 'geojson', data: graticule },
    flight: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'ocean', type: 'background', paint: { 'background-color': '#15263a' } },
    { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#555956' } },
    {
      id: 'borders', type: 'line', source: 'land',
      paint: { 'line-color': '#fff7ec', 'line-width': 0.65, 'line-opacity': 0.23 },
    },
    {
      id: 'grid', type: 'line', source: 'grid',
      paint: { 'line-color': '#afb9c5', 'line-width': 0.8, 'line-opacity': 0.15 },
    },
    {
      id: 'route-shadow', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#14121b', 'line-width': 6, 'line-opacity': 0.75 },
    },
    {
      id: 'route', type: 'line', source: 'flight', filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffbd79', 'line-width': 2.8 },
    },
    {
      id: 'airports', type: 'circle', source: 'flight', filter: ['==', ['get', 'kind'], 'airport'],
      paint: {
        'circle-radius': 5.5, 'circle-color': '#ffbd79',
        'circle-stroke-width': 2.5, 'circle-stroke-color': '#160f15',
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
