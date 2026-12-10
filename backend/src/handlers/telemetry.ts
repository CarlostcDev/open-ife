import { flightTelemetrySchema } from '../../../packages/contracts/src/index.js';
import { ApiEvent, ApiResponse, parseBody, response } from '../http.js';
import { getRecord, putRecord } from '../repository.js';

export async function ingest(event: ApiEvent): Promise<ApiResponse> {
  try {
    const parsed = flightTelemetrySchema.safeParse(parseBody(event));
    if (!parsed.success) return response(422, { code: 'VALIDATION_ERROR', issues: parsed.error.issues });
    const telemetry = parsed.data;
    await putRecord(`FLIGHT#${telemetry.flightNumber}`, `TELEMETRY#${telemetry.timestamp}`, { entity: 'TELEMETRY', ...telemetry });
    return response(202, { accepted: true });
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(error instanceof Error && error.message === 'INVALID_JSON' ? 400 : 500, { code: 'TELEMETRY_UNAVAILABLE' });
  }
}

export async function latest(event: ApiEvent & { readonly pathParameters?: { readonly flightNumber?: string } }): Promise<ApiResponse> {
  const flightNumber = event.pathParameters?.flightNumber;
  if (!flightNumber) return response(400, { code: 'FLIGHT_REQUIRED' });
  const data = await getRecord(`FLIGHT#${flightNumber}`, 'LATEST');
  return data ? response(200, data) : response(404, { code: 'TELEMETRY_NOT_FOUND' });
}
