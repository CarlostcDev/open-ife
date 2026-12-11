import type {
  FlightDefinition,
  FlightRecord,
  FlightResponse,
  FlightTelemetry,
} from '../../../packages/contracts/src/index.js';
import { HttpError } from '../errors.js';
import type { Store } from '../storage/store.js';

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
function degrees(radiansValue: number): number {
  return (radiansValue * 180) / Math.PI;
}

function distance(from: readonly [number, number], to: readonly [number, number]): number {
  const deltaLat = radians(to[1] - from[1]);
  const deltaLon = radians(to[0] - from[0]);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(from[1])) * Math.cos(radians(to[1])) * Math.sin(deltaLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function bearing(from: readonly [number, number], to: readonly [number, number]): number {
  const delta = radians(to[0] - from[0]);
  const latitude = radians(from[1]);
  const target = radians(to[1]);
  const angle = Math.atan2(
    Math.sin(delta) * Math.cos(target),
    Math.cos(latitude) * Math.sin(target) - Math.sin(latitude) * Math.cos(target) * Math.cos(delta),
  );
  return (degrees(angle) + 360) % 360;
}

function progressPoint(
  from: readonly [number, number],
  to: readonly [number, number],
  fraction: number,
): [number, number] {
  const arc = distance(from, to) / 6371;
  if (Math.abs(Math.sin(arc)) < 0.000001)
    return [from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction];
  const first = Math.sin((1 - fraction) * arc) / Math.sin(arc);
  const last = Math.sin(fraction * arc) / Math.sin(arc);
  const x =
    first * Math.cos(radians(from[1])) * Math.cos(radians(from[0])) +
    last * Math.cos(radians(to[1])) * Math.cos(radians(to[0]));
  const y =
    first * Math.cos(radians(from[1])) * Math.sin(radians(from[0])) +
    last * Math.cos(radians(to[1])) * Math.sin(radians(to[0]));
  const z = first * Math.sin(radians(from[1])) + last * Math.sin(radians(to[1]));
  return [degrees(Math.atan2(y, x)), degrees(Math.atan2(z, Math.hypot(x, y)))];
}

export class Flights {
  private readonly start = Date.now();
  private readonly advances = new Map<string, number>();
  constructor(
    private readonly store: Store,
    private readonly demo: boolean,
  ) {}

  async definition(id: string): Promise<FlightDefinition> {
    const row = await this.store.get<FlightDefinition>({ pk: 'FLEET', sk: 'FLIGHT#' + id });
    if (!row) throw new HttpError(404, 'FLIGHT_NOT_FOUND');
    return row.value;
  }

  async list(): Promise<readonly FlightRecord[]> {
    return (await this.store.list<FlightDefinition>('FLEET', 'FLIGHT#')).map((row) => ({
      id: row.sk.slice(7),
      ...row.value,
    }));
  }

  async put(id: string, value: FlightDefinition): Promise<FlightRecord> {
    await this.store.put({ pk: 'FLEET', sk: 'FLIGHT#' + id }, value);
    return { id, ...value };
  }

  async read(id: string): Promise<FlightResponse> {
    const { destinationGuide, icao24, callsign, ...definition } = await this.definition(id);
    const observed = (
      await this.store.get<FlightTelemetry>({ pk: 'FLIGHT#' + id, sk: 'TELEMETRY' })
    )?.value;
    const valid = observed?.flightNumber === definition.flightNumber ? observed : undefined;
    const configuredAge = Number(process.env['TELEMETRY_MAX_AGE_SECONDS']);
    const maximumAge = Number.isFinite(configuredAge) && configuredAge >= 120 && configuredAge <= 7200
      ? configuredAge * 1000
      : 120000;
    const source = this.demo
      ? 'demo'
      : valid && Date.now() - Date.parse(valid.timestamp) <= maximumAge
        ? 'live'
        : 'unavailable';
    const telemetry = valid ?? (this.demo ? this.simulate(id, definition) : null);
    const coordinates = telemetry
      ? ([telemetry.longitude, telemetry.latitude] as [number, number])
      : null;
    const flown = coordinates ? distance(definition.originCoordinates, coordinates) : null;
    const remaining = coordinates ? distance(coordinates, definition.destinationCoordinates) : null;
    const progress =
      flown !== null && remaining !== null && flown + remaining > 0
        ? Math.round((flown / (flown + remaining)) * 100)
        : null;
    const minutes =
      telemetry && telemetry.speedKph > 50 && remaining !== null
        ? Math.round((remaining / telemetry.speedKph) * 60)
        : null;
    const eta =
      minutes === null
        ? null
        : String(Math.floor(minutes / 60)).padStart(2, '0') +
          ':' +
          String(minutes % 60).padStart(2, '0');
    return {
      flight: {
        id,
        ...definition,
        coordinates,
        progress,
        eta,
        updatedAt: telemetry?.timestamp ?? null,
        altitude: telemetry?.altitudeMeters ?? null,
        speed: telemetry?.speedKph ?? null,
        outsideTemperature: telemetry?.outsideTemperature ?? null,
      },
      destination: destinationGuide,
      telemetry,
      telemetrySource: source,
    };
  }

  async ingest(id: string, input: FlightTelemetry): Promise<boolean> {
    const flight = await this.definition(id);
    if (flight.flightNumber.replace(/\s/g, '') !== input.flightNumber.replace(/\s/g, '')) {
      throw new HttpError(403, 'FLIGHT_MISMATCH');
    }
    const observed = Date.parse(input.timestamp);
    if (observed > Date.now() + 30000) throw new HttpError(422, 'FUTURE_TELEMETRY');
    const telemetry = {
      ...input,
      flightNumber: flight.flightNumber,
      timestamp: new Date(observed).toISOString(),
    };
    const key = { pk: 'FLIGHT#' + id, sk: 'TELEMETRY' };
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await this.store.get<FlightTelemetry>(key);
      if (current && Date.parse(current.value.timestamp) >= observed) return false;
      if (await this.store.put(key, telemetry, current?.revision ?? null)) return true;
    }
    throw new HttpError(409, 'TELEMETRY_CONFLICT');
  }

  async advance(id: string): Promise<FlightResponse> {
    await this.definition(id);
    this.advances.set(id, (this.advances.get(id) ?? 0) + 1);
    return this.read(id);
  }

  private simulate(
    id: string,
    flight: Omit<FlightDefinition, 'destinationGuide'>,
  ): FlightTelemetry {
    const elapsed = (Date.now() - this.start) / 1000;
    const fraction = Math.min(1, 0.62 + elapsed / 5400 + 0.01 * (this.advances.get(id) ?? 0));
    const location = progressPoint(
      flight.originCoordinates,
      flight.destinationCoordinates,
      fraction,
    );
    const landing = Math.max(0, Math.min(1, (1 - fraction) / 0.15));
    return {
      flightNumber: flight.flightNumber,
      timestamp: new Date().toISOString(),
      latitude: location[1],
      longitude: location[0],
      headingDegrees: bearing(location, flight.destinationCoordinates),
      altitudeMeters: Math.round(11278 * landing),
      speedKph: Math.round(846 * landing),
      outsideTemperature: -54,
    };
  }
}
