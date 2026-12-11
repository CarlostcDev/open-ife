import { describe, expect, it } from 'vitest';
import type { FlightResponse } from '../../../../../../packages/contracts/src/index';
import { routeBounds, routeFeatures } from './map-style';

const flight: FlightResponse['flight'] = {
  id: 'TEST1',
  flightNumber: 'OI 21',
  origin: 'Fiyi',
  destination: 'Samoa',
  originCode: 'NAN',
  destinationCode: 'APW',
  originCoordinates: [177.45, -17.76],
  destinationCoordinates: [-172, -13.83],
  departure: '11:00',
  arrival: '14:00',
  coordinates: [179, -18],
  progress: 10,
  altitude: null,
  speed: null,
  outsideTemperature: null,
  eta: null,
  updatedAt: null,
};

describe('geodesic route', () => {
  it('splits the line at the antimeridian and fits the shorter span', () => {
    const [route] = routeFeatures(flight).features;
    expect(route.geometry.type).toBe('MultiLineString');
    if (route.geometry.type !== 'MultiLineString') return;
    expect(route.geometry.coordinates).toHaveLength(2);
    expect(route.geometry.coordinates[0].at(-1)?.[0]).toBe(180);
    expect(route.geometry.coordinates[1][0][0]).toBe(-180);
    const [west, east] = routeBounds(flight);
    expect(east[0] - west[0]).toBeLessThan(12);
  });

  it('includes the observed aircraft position when fitting the flight', () => {
    const [west, east] = routeBounds({ ...flight, coordinates: [180, -22] });
    expect(east[0]).toBeGreaterThan(180);
    expect(west[1]).toBe(-22);
  });
});
