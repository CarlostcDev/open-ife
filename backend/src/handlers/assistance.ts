import { assistanceRequestSchema } from '../../../packages/contracts/src/index.js';
import { ApiEvent, ApiResponse, parseBody, response } from '../http.js';
import { putRecord } from '../repository.js';

export async function handler(event: ApiEvent): Promise<ApiResponse> {
  try {
    const parsed = assistanceRequestSchema.safeParse(parseBody(event));
    if (!parsed.success) return response(422, { code: 'VALIDATION_ERROR', issues: parsed.error.issues });
    const request = parsed.data;
    const id = crypto.randomUUID();
    await putRecord(`FLIGHT#${request.flightId}`, `ASSISTANCE#${id}`, { id, entity: 'ASSISTANCE', seat: request.seat, category: request.category, status: 'open' });
    return response(202, { id, status: 'open' });
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(error instanceof Error && error.message === 'INVALID_JSON' ? 400 : 500, { code: 'ASSISTANCE_UNAVAILABLE' });
  }
}
