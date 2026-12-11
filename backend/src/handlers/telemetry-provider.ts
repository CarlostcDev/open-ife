import { flightTelemetrySchema, identifierSchema } from '../../../packages/contracts/src/index.js';
import { FlightRecord } from '../../../packages/contracts/src/index.js';
import { HttpError, httpsAddress, requireEnv, validate } from '../errors.js';
import { Flights } from '../features/flights.js';
import { fetchOpenSky, isOpenSky } from '../features/open-sky.js';
import { productionStore } from '../runtime.js';
import { readSecret } from '../storage/secrets.js';

export async function handler(event: {
  readonly flightId?: string;
}): Promise<{ readonly polled: number; readonly accepted: number }> {
  const provider = httpsAddress(requireEnv('TELEMETRY_PROVIDER_URL'));
  const secretArn = process.env['TELEMETRY_PROVIDER_SECRET_ARN'];
  const flights = new Flights(productionStore(), false);
  const selected =
    event.flightId === undefined ? undefined : validate(identifierSchema, event.flightId);
  const records = selected
    ? [{ id: selected, ...(await flights.definition(selected)) }]
    : await flights.list();

  if (isOpenSky(provider)) {
    if (!secretArn) throw new HttpError(503, 'TELEMETRY_PROVIDER_SECRET_REQUIRED');
    let accepted = 0;
    const configured = records.filter((flight) => flight.icao24);
    for (let offset = 0; offset < configured.length; offset += 20) {
      const observed = await fetchOpenSky(
        provider,
        secretArn,
        configured.slice(offset, offset + 20),
      );
      const results = await Promise.all(
        [...observed].map(([id, state]) => flights.ingest(id, state)),
      );
      accepted += results.filter(Boolean).length;
    }
    return { polled: configured.length, accepted };
  }

  const token = secretArn ? await readSecret(secretArn, 'TELEMETRY_PROVIDER_TOKEN') : undefined;
  async function poll(flight: FlightRecord): Promise<boolean> {
    const url = new URL(provider);
    url.searchParams.set('flightId', flight.id);
    url.searchParams.set('flightNumber', flight.flightNumber);
    const response = await fetch(url, {
      headers: token ? { authorization: 'Bearer ' + token } : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new HttpError(502, 'TELEMETRY_PROVIDER_ERROR');
    return flights.ingest(flight.id, validate(flightTelemetrySchema, await response.json()));
  }

  let accepted = 0;
  const failures: string[] = [];
  for (let offset = 0; offset < records.length; offset += 4) {
    const batch = records.slice(offset, offset + 4);
    const polled = await Promise.allSettled(batch.map(poll));
    polled.forEach((result, index) => {
      if (result.status === 'fulfilled') accepted += Number(result.value);
      else failures.push(batch[index].id);
    });
  }
  if (failures.length) {
    console.error(JSON.stringify({ code: 'TELEMETRY_PROVIDER_ERROR', flights: failures }));
    throw new HttpError(502, 'TELEMETRY_PROVIDER_ERROR');
  }
  return { polled: records.length, accepted };
}
