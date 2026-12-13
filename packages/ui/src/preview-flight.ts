import type {
  AssistantRequest,
  AssistantResponse,
  FlightRecord,
  FlightResponse,
  FlightTelemetry,
} from '../../contracts/src/index';

type Position = [number, number];

const radians = Math.PI / 180;
const earthRadius = 6371;
const simulatedDuration = 5_400_000;
const stepLength = simulatedDuration / 100;
const initialProgress = 0.62;
export const previewCycleSteps = 38;

function angularDistance(from: Position, to: Position): number {
  const latitude = (to[1] - from[1]) * radians;
  const longitude = (to[0] - from[0]) * radians;
  const angle =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(from[1] * radians) * Math.cos(to[1] * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(angle)));
}

function greatCircle(from: Position, to: Position, fraction: number): Position {
  const angle = angularDistance(from, to);
  if (Math.abs(Math.sin(angle)) < 0.000001) {
    return [from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction];
  }
  const start = Math.sin((1 - fraction) * angle) / Math.sin(angle);
  const end = Math.sin(fraction * angle) / Math.sin(angle);
  const x =
    start * Math.cos(from[1] * radians) * Math.cos(from[0] * radians) +
    end * Math.cos(to[1] * radians) * Math.cos(to[0] * radians);
  const y =
    start * Math.cos(from[1] * radians) * Math.sin(from[0] * radians) +
    end * Math.cos(to[1] * radians) * Math.sin(to[0] * radians);
  const z = start * Math.sin(from[1] * radians) + end * Math.sin(to[1] * radians);
  return [Math.atan2(y, x) / radians, Math.atan2(z, Math.hypot(x, y)) / radians];
}

function bearing(from: Position, to: Position): number {
  const difference = (to[0] - from[0]) * radians;
  const start = from[1] * radians;
  const end = to[1] * radians;
  const angle = Math.atan2(
    Math.sin(difference) * Math.cos(end),
    Math.cos(start) * Math.sin(end) - Math.sin(start) * Math.cos(end) * Math.cos(difference),
  );
  return (angle / radians + 360) % 360;
}

export function previewSnapshot(
  record: FlightRecord,
  simulation: { readonly startedAt: number; readonly advances: number },
  source: FlightTelemetry | undefined,
  now: number,
): FlightResponse {
  const { destinationGuide, icao24: _transponder, callsign: _callsign, ...flight } = record;
  const elapsed = Math.max(0, now - simulation.startedAt);
  const travelled = (elapsed + simulation.advances * stepLength) % (stepLength * previewCycleSteps);
  const fraction = initialProgress + travelled / simulatedDuration;
  const position = greatCircle(flight.originCoordinates, flight.destinationCoordinates, fraction);
  const landing = Math.max(0, Math.min(1, (1 - fraction) / 0.15));
  const telemetry =
    source?.flightNumber === flight.flightNumber
      ? source
      : {
          flightNumber: flight.flightNumber,
          timestamp: new Date(now).toISOString(),
          longitude: position[0],
          latitude: position[1],
          headingDegrees: bearing(position, flight.destinationCoordinates),
          altitudeMeters: Math.round(11278 * landing),
          speedKph: Math.round(846 * landing),
          outsideTemperature: -54,
        };
  const coordinates: Position = [telemetry.longitude, telemetry.latitude];
  const flown = angularDistance(flight.originCoordinates, coordinates);
  const remaining = angularDistance(coordinates, flight.destinationCoordinates);
  const minutes =
    telemetry.speedKph > 50
      ? Math.round(((remaining * earthRadius) / telemetry.speedKph) * 60)
      : null;
  const eta =
    minutes === null
      ? null
      : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

  return {
    flight: {
      ...flight,
      coordinates,
      progress: remaining + flown > 0 ? Math.round((flown / (flown + remaining)) * 100) : null,
      altitude: telemetry.altitudeMeters,
      speed: telemetry.speedKph,
      outsideTemperature: telemetry.outsideTemperature ?? null,
      eta,
      updatedAt: new Date(telemetry.timestamp).toISOString(),
    },
    destination: destinationGuide,
    telemetrySource: 'demo',
    telemetry,
  };
}

export function previewAssistant(
  { question, locale }: AssistantRequest,
  { flight, destination }: FlightResponse,
): AssistantResponse {
  const query = question.toLowerCase();
  if (/weather|météo|veður|clima|temperatura|tiempo/.test(query)) {
    const messages = {
      ES: 'El modo de demostración no dispone de meteorología en tiempo real.',
      EN: 'Live weather is unavailable in demonstration mode.',
      FR: 'La météo en direct est indisponible en mode démonstration.',
      IS: 'Rauntímaveður er ekki tiltækt í sýningarham.',
    };
    return { answer: messages[locale], source: 'demo' };
  }
  if (/arriv|land|lleg|aterriz|lendi/.test(query)) {
    const labels = {
      ES: 'Llegada programada',
      EN: 'Scheduled arrival',
      FR: 'Arrivée prévue',
      IS: 'Áætluð lending',
    };
    return {
      answer: labels[locale] + ' · ' + flight.destination + ' ' + flight.arrival,
      source: 'demo',
    };
  }
  if (/visit|destin|reyk|reiki|attraction|heimsæk/.test(query)) {
    return {
      answer: destination.name + ' · ' + destination.highlights.map(({ name }) => name).join(' · '),
      source: 'demo',
    };
  }
  const format = new Intl.NumberFormat(locale.toLowerCase());
  const altitude = flight.altitude === null ? '' : ' · ' + format.format(flight.altitude) + ' m';
  const speed = flight.speed === null ? '' : ' · ' + format.format(flight.speed) + ' km/h';
  return {
    answer:
      flight.flightNumber +
      ' · ' +
      flight.originCode +
      ' → ' +
      flight.destinationCode +
      altitude +
      speed,
    source: 'demo',
  };
}
