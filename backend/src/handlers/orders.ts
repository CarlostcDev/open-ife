import { PutEventsCommand, EventBridgeClient } from '@aws-sdk/client-eventbridge';
import { orderRequestSchema } from '../../../packages/contracts/src/index.js';
import { ApiEvent, ApiResponse, parseBody, response } from '../http.js';
import { getRecord, putRecord } from '../repository.js';

const eventBridge = new EventBridgeClient({});

export async function handler(event: ApiEvent): Promise<ApiResponse> {
  try {
    const parsed = orderRequestSchema.safeParse(parseBody(event));
    if (!parsed.success) return response(422, { code: 'VALIDATION_ERROR', issues: parsed.error.issues });
    const order = parsed.data;
    const id = order.idempotencyKey;
    const existing = await getRecord<{ id: string }>(`FLIGHT#${order.flightId}`, `ORDER#${id}`);
    if (existing) return response(200, { id, status: 'accepted', duplicate: true });
    await putRecord(`FLIGHT#${order.flightId}`, `ORDER#${id}`, { id, entity: 'ORDER', seat: order.seat, lines: order.lines, status: 'accepted' });
    await eventBridge.send(new PutEventsCommand({ Entries: [{ Source: 'openife.orders', DetailType: 'OrderAccepted', Detail: JSON.stringify({ id, flightId: order.flightId, seat: order.seat }), EventBusName: process.env.EVENT_BUS_NAME }] }));
    return response(202, { id, status: 'accepted', duplicate: false });
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(error instanceof Error && error.message === 'INVALID_JSON' ? 400 : 500, { code: 'ORDER_UNAVAILABLE' });
  }
}
