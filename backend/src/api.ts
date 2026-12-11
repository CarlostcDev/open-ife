import { z } from 'zod';
import {
  assistanceRequestSchema,
  assistanceUpdateSchema,
  assistantRequestSchema,
  catalogItemSchema,
  flightDefinitionSchema,
  flightTelemetrySchema,
  identifierSchema,
  menuItemSchema,
  orderRequestSchema,
  orderUpdateSchema,
  sessionRequestSchema,
} from '../../packages/contracts/src/index.js';
import type { Authenticate, Principal, createDemoAuth } from './auth.js';
import { authorize } from './auth.js';
import { HttpError, parseJson, validate } from './errors.js';
import type { AskAssistant } from './features/assistant.js';
import type { Catalog } from './features/content.js';
import { Flights } from './features/flights.js';
import { Operations } from './features/operations.js';
import { configureIce, limit, Realtime } from './features/realtime.js';
import type { Store } from './storage/store.js';

export interface Request {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly query: URLSearchParams;
  readonly body?: string;
  readonly requestId: string;
}

export interface ApiResponse {
  readonly statusCode: number;
  readonly headers: Record<string, string>;
  readonly body: string;
}

interface ApiOptions {
  readonly store: Store;
  readonly catalog: Catalog;
  readonly authenticate: Authenticate;
  readonly assistant: AskAssistant;
  readonly demoSession?: ReturnType<typeof createDemoAuth>['issue'];
  readonly allowsOrigin: (origin: string) => boolean;
  readonly websockets: boolean;
}

function header(request: Request, name: string): string | undefined {
  return Object.entries(request.headers).find(([key]) => key.toLowerCase() === name)?.[1];
}

function chooseFlight(principal: Principal, request: Request): string {
  const requested = request.query.get('flightId');
  if (!requested) return principal.flightId;
  if (principal.role !== 'admin' && principal.flightId !== requested)
    throw new HttpError(403, 'FLIGHT_FORBIDDEN');
  return validate(identifierSchema, requested);
}

function payload<T extends { readonly id: string }>(
  schema: z.ZodType<T>,
  body: unknown,
  id: string,
): T {
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    throw new HttpError(422, 'VALIDATION_ERROR');
  if ('id' in body && body.id !== id) throw new HttpError(422, 'IDENTIFIER_MISMATCH');
  return validate(schema, { ...body, id });
}

export function createApi(options: ApiOptions): (request: Request) => Promise<ApiResponse> {
  const { store, catalog, authenticate, assistant, demoSession, allowsOrigin, websockets } =
    options;
  const isDemo = Boolean(demoSession);
  const flights = new Flights(store, isDemo);
  const operations = new Operations(store);
  const realtime = new Realtime(store);

  return async (request) => {
    const origin = header(request, 'origin');
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-request-id': request.requestId,
      vary: 'Origin',
    };
    if (origin && allowsOrigin(origin)) {
      headers['access-control-allow-origin'] = origin;
      headers['access-control-allow-methods'] = 'GET, POST, PATCH, PUT, OPTIONS';
      headers['access-control-allow-headers'] = 'authorization, content-type';
      headers['access-control-max-age'] = '600';
    }

    const respond = (statusCode: number, body?: unknown): ApiResponse => ({
      statusCode,
      headers,
      body: body === undefined ? '' : JSON.stringify(body),
    });

    try {
      const { method, path } = request;
      const route = path.replace(/\/$/, '') || '/';
      if (method === 'OPTIONS') return respond(origin && !allowsOrigin(origin) ? 403 : 204);
      if (method === 'GET' && route === '/health')
        return respond(200, { status: 'ok', mode: isDemo ? 'demo' : 'production' });
      if (method === 'POST' && route === '/session') {
        if (!demoSession) throw new HttpError(404, 'ROUTE_NOT_FOUND');
        const { role, seat } = validate(sessionRequestSchema, parseJson(request.body));
        return respond(200, await demoSession(role, seat));
      }

      const identity = await authenticate(header(request, 'authorization'));
      if (method === 'GET' && route === '/session') {
        const { expiresAt, ...clientIdentity } = identity;
        return respond(200, { identity: clientIdentity });
      }

      if (method === 'GET' && route === '/flight')
        return respond(200, await flights.read(chooseFlight(identity, request)));
      if (method === 'POST' && route === '/simulator/advance' && isDemo)
        return respond(200, await flights.advance(chooseFlight(identity, request)));
      if (method === 'GET' && route === '/catalog')
        return respond(200, { items: await catalog.list() });
      if (method === 'GET' && route === '/menu')
        return respond(200, { items: await operations.menu(identity.role === 'admin') });
      if (method === 'GET' && route === '/operations') {
        authorize(identity, ['passenger', 'crew', 'admin']);
        return respond(
          200,
          await operations.list(
            chooseFlight(identity, request),
            identity.role === 'passenger' ? identity.seat : undefined,
          ),
        );
      }
      if (method === 'GET' && route === '/flights') {
        authorize(identity, ['admin']);
        return respond(200, { items: await flights.list() });
      }
      if (method === 'POST' && route === '/orders') {
        authorize(identity, ['passenger']);
        const order = validate(orderRequestSchema, parseJson(request.body));
        await flights.definition(identity.flightId);
        return respond(202, await operations.order(identity, order));
      }
      if (method === 'POST' && route === '/assistance') {
        authorize(identity, ['passenger']);
        const assistance = validate(assistanceRequestSchema, parseJson(request.body));
        await flights.definition(identity.flightId);
        return respond(202, await operations.assistance(identity, assistance));
      }
      if (method === 'POST' && route === '/telemetry') {
        authorize(identity, ['telemetry']);
        return respond(202, {
          accepted: await flights.ingest(
            identity.flightId,
            validate(flightTelemetrySchema, parseJson(request.body)),
          ),
        });
      }
      if (method === 'POST' && route === '/assistant') {
        authorize(identity, ['passenger']);
        const asked = validate(assistantRequestSchema, parseJson(request.body));
        await limit(store, identity, 'assistant', 12);
        return respond(200, await assistant(asked, await flights.read(identity.flightId)));
      }
      if (method === 'POST' && route === '/realtime/tickets') {
        authorize(identity, ['passenger']);
        if (!websockets) throw new HttpError(503, 'REALTIME_DISABLED');
        await flights.definition(identity.flightId);
        await limit(store, identity, 'realtime', 20);
        return respond(201, await realtime.ticket(identity, await configureIce(isDemo, identity)));
      }

      const match = route.match(/^\/(orders|assistance|flights|catalog|menu)\/([^/]+)$/);
      if (!match) throw new HttpError(404, 'ROUTE_NOT_FOUND');
      const [, entity, rawId] = match;
      if (method === 'PATCH' && (entity === 'orders' || entity === 'assistance')) {
        authorize(identity, ['crew', 'admin']);
        const id = validate(z.uuid(), rawId);
        const body = parseJson(request.body);
        const flightId = chooseFlight(identity, request);
        if (entity === 'orders')
          return respond(
            200,
            await operations.updateOrder(flightId, id, validate(orderUpdateSchema, body).status),
          );
        return respond(
          200,
          await operations.updateAssistance(
            flightId,
            id,
            validate(assistanceUpdateSchema, body).status,
          ),
        );
      }
      if (method === 'PUT') {
        authorize(identity, ['admin']);
        const id = validate(identifierSchema, rawId);
        const body = parseJson(request.body);
        if (entity === 'flights') {
          const record = payload(flightDefinitionSchema.extend({ id: identifierSchema }), body, id);
          return respond(200, await flights.put(id, flightDefinitionSchema.parse(record)));
        }
        if (entity === 'catalog') {
          const item = payload(catalogItemSchema, body, id);
          await catalog.put(item);
          return respond(200, item);
        }
        if (entity === 'menu') {
          const item = payload(menuItemSchema, body, id);
          await operations.putMenu(item);
          return respond(200, item);
        }
      }
      throw new HttpError(404, 'ROUTE_NOT_FOUND');
    } catch (error) {
      if (error instanceof HttpError)
        return respond(error.status, {
          code: error.code,
          issues: error.details,
          requestId: request.requestId,
        });
      console.error(
        JSON.stringify({
          requestId: request.requestId,
          error: error instanceof Error ? error.name : 'Unknown',
        }),
      );
      return respond(500, { code: 'UNEXPECTED_ERROR', requestId: request.requestId });
    }
  };
}
