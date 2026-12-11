import { z } from 'zod';
import {
  flightTelemetrySchema,
  type FlightRecord,
  type FlightTelemetry,
} from '../../../packages/contracts/src/index.js';
import { HttpError } from '../errors.js';
import { readSecret } from '../storage/secrets.js';

const accessTokenEndpoint =
  'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
const credentialsSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
});
const feedSchema = z.object({ states: z.array(z.array(z.unknown())).nullable() });

let cached:
  { readonly secretArn: string; readonly token: string; readonly expiresAt: number } | undefined;

export function isOpenSky(address: URL): boolean {
  return (
    ['opensky-network.org', 'dev.opensky-network.org'].includes(address.hostname) &&
    address.pathname.replace(/\/$/, '') === '/api/states/all'
  );
}

async function getToken(secretArn: string): Promise<string> {
  if (cached?.secretArn === secretArn && cached.expiresAt > Date.now() + 30000) return cached.token;
  const [id, secret] = await Promise.all([
    readSecret(secretArn, 'OPEN_SKY_CLIENT_ID'),
    readSecret(secretArn, 'OPEN_SKY_CLIENT_SECRET'),
  ]);
  const response = await fetch(accessTokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: id,
      client_secret: secret,
    }),
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  });
  if (!response.ok) throw new HttpError(502, 'TELEMETRY_PROVIDER_AUTH_ERROR');
  const credentials = credentialsSchema.safeParse(await response.json());
  if (!credentials.success) throw new HttpError(502, 'TELEMETRY_PROVIDER_AUTH_ERROR');
  cached = {
    secretArn,
    token: credentials.data.access_token,
    expiresAt: Date.now() + credentials.data.expires_in * 1000,
  };
  return cached.token;
}

export function mapOpenSkyResponse(
  value: unknown,
  flight: FlightRecord,
): FlightTelemetry | undefined {
  const envelope = feedSchema.safeParse(value);
  if (!envelope.success) throw new HttpError(502, 'INVALID_TELEMETRY_PROVIDER_RESPONSE');
  const state = envelope.data.states?.find(
    (vector) => flight.icao24 && vector[0] === flight.icao24,
  );
  if (!state) return;
  const callsign = typeof state[1] === 'string' ? state[1].trim().toUpperCase() : undefined;
  if (flight.callsign && callsign !== flight.callsign) return;
  const timestamp = state[3];
  if (
    typeof timestamp !== 'number' ||
    !Number.isInteger(timestamp) ||
    timestamp <= 0 ||
    timestamp > Date.now() / 1000 + 30
  )
    return;
  const altitude = state[13] ?? state[7];
  const metersPerSecond = state[9];
  if (typeof metersPerSecond !== 'number' || typeof altitude !== 'number') return;
  const parsed = flightTelemetrySchema.safeParse({
    flightNumber: flight.flightNumber,
    timestamp: new Date(timestamp * 1000).toISOString(),
    longitude: state[5],
    latitude: state[6],
    altitudeMeters: altitude,
    speedKph: metersPerSecond * 3.6,
    headingDegrees: state[10],
  });
  return parsed.success ? parsed.data : undefined;
}

export async function fetchOpenSky(
  address: URL,
  secretArn: string,
  flights: readonly FlightRecord[],
): Promise<ReadonlyMap<string, FlightTelemetry>> {
  const url = new URL(address.origin + address.pathname);
  const aircraft = new Set(flights.flatMap((flight) => (flight.icao24 ? [flight.icao24] : [])));
  if (!aircraft.size) return new Map();
  for (const id of aircraft) url.searchParams.append('icao24', id);
  const fetchStates = (token: string): Promise<Response> =>
    fetch(url, {
      headers: { authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
  let response = await fetchStates(await getToken(secretArn));
  if (response.status === 401) {
    cached = undefined;
    await response.body?.cancel();
    response = await fetchStates(await getToken(secretArn));
  }
  if (!response.ok) throw new HttpError(502, 'TELEMETRY_PROVIDER_ERROR');
  const value: unknown = await response.json();
  return new Map(
    flights.flatMap((flight) => {
      const telemetry = mapOpenSkyResponse(value, flight);
      return telemetry ? [[flight.id, telemetry] as const] : [];
    }),
  );
}
