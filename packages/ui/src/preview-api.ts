import { z } from 'zod';
import {
  assistanceRequestSchema,
  assistanceResultSchema,
  assistanceUpdateSchema,
  assistantRequestSchema,
  catalogItemSchema,
  flightRecordSchema,
  flightTelemetrySchema,
  identifierSchema,
  menuItemSchema,
  orderRequestSchema,
  orderResultSchema,
  orderUpdateSchema,
  sessionRequestSchema,
  type AssistanceRequest,
  type AssistanceResult,
  type AssistanceStatus,
  type FlightRecord,
  type FlightTelemetry,
  type Identity,
  type OrderRequest,
  type OrderResult,
  type OrderStatus,
} from '../../contracts/src/index';
import { previewAssistant, previewCycleSteps, previewSnapshot } from './preview-flight';
import { previewCatalog, previewFlight, previewIdentity, previewMenu } from './preview-seeds';
import { PREVIEW_STORAGE_KEY } from './runtime';

type PreviewStorage = Pick<Storage, 'getItem' | 'setItem'>;
type Reply = { readonly status: number; readonly data: unknown };

const simulationSchema = z.object({
  id: identifierSchema,
  startedAt: z.number().int().nonnegative(),
  advances: z.number().int().min(0).max(100),
  source: flightTelemetrySchema.optional(),
});
const stateSchema = z.object({
  flights: z.array(flightRecordSchema),
  menu: z.array(menuItemSchema),
  catalog: z.array(catalogItemSchema),
  orders: z.array(z.object({ fingerprint: z.string(), item: orderResultSchema })),
  assistance: z.array(z.object({ fingerprint: z.string(), item: assistanceResultSchema })),
  simulations: z.array(simulationSchema),
});
type PreviewState = z.infer<typeof stateSchema>;
type Simulation = z.infer<typeof simulationSchema>;

const orderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['accepted', 'cancelled'],
  accepted: ['fulfilled', 'cancelled'],
  fulfilled: [],
  cancelled: [],
};
const assistanceTransitions: Record<AssistanceStatus, readonly AssistanceStatus[]> = {
  open: ['acknowledged'],
  acknowledged: ['resolved'],
  resolved: [],
};

class PreviewError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues?: unknown,
  ) {
    super(code);
  }
}

function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new PreviewError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues.map(({ path, code }) => ({ path, code })),
    );
  }
  return parsed.data;
}

function authorize(identity: Identity, roles: readonly Identity['role'][]): void {
  if (!roles.includes(identity.role)) throw new PreviewError(403, 'ROLE_FORBIDDEN');
}

function selectFlight(identity: Identity, query: URLSearchParams): string {
  const requested = query.get('flightId');
  if (!requested) return identity.flightId;
  if (identity.role !== 'admin' && requested !== identity.flightId) {
    throw new PreviewError(403, 'FLIGHT_FORBIDDEN');
  }
  return validate(identifierSchema, requested);
}

function flightById(state: PreviewState, id: string): FlightRecord {
  const flight = state.flights.find((item) => item.id === id);
  if (!flight) throw new PreviewError(404, 'FLIGHT_NOT_FOUND');
  return flight;
}

function simulationFor(state: PreviewState, id: string, now: number): Simulation {
  return (
    state.simulations.find((simulation) => simulation.id === id) ?? {
      id,
      startedAt: now,
      advances: 0,
    }
  );
}

function snapshot(state: PreviewState, id: string, now: number) {
  const simulation = simulationFor(state, id, now);
  return previewSnapshot(flightById(state, id), simulation, simulation.source, now);
}

function upsert<T extends { readonly id: string }>(items: T[], item: T): T {
  const index = items.findIndex(({ id }) => id === item.id);
  if (index < 0) items.push(item);
  else items[index] = item;
  return item;
}

function content<T extends { readonly id: string }>(
  schema: z.ZodType<T>,
  value: unknown,
  id: string,
): T {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new PreviewError(422, 'VALIDATION_ERROR');
  if ('id' in value && value.id !== id) throw new PreviewError(422, 'IDENTIFIER_MISMATCH');
  return validate(schema, { ...value, id });
}

function seatScope(
  identity: Identity,
  input: { readonly seat: string; readonly flightId: string },
): void {
  if (identity.flightId !== input.flightId || identity.seat !== input.seat) {
    throw new PreviewError(403, 'SEAT_FORBIDDEN');
  }
}

function previous<T extends { readonly id: string; readonly flightId: string }>(
  rows: readonly { readonly fingerprint: string; readonly item: T }[],
  input: { readonly flightId: string; readonly idempotencyKey: string },
  fingerprint: string,
): T | undefined {
  const row = rows.find(
    ({ item }) => item.id === input.idempotencyKey && item.flightId === input.flightId,
  );
  if (row && row.fingerprint !== fingerprint) throw new PreviewError(409, 'IDEMPOTENCY_CONFLICT');
  return row?.item;
}

function createOrder(
  state: PreviewState,
  identity: Identity,
  input: OrderRequest,
  now: number,
): OrderResult {
  seatScope(identity, input);
  const fingerprint = JSON.stringify([
    identity.subject,
    {
      ...input,
      lines: [...input.lines].sort((a, b) => a.productId.localeCompare(b.productId)),
    },
  ]);
  const existing = previous(state.orders, input, fingerprint);
  if (existing) return existing;

  const menu = new Map(
    state.menu.filter((entry) => entry.available).map((entry) => [entry.id, entry]),
  );
  const lines = input.lines.map((line) => {
    const product = menu.get(line.productId);
    if (!product) throw new PreviewError(422, 'PRODUCT_UNAVAILABLE');
    return { ...line, name: product.name, unitPrice: product.price };
  });
  const cents = lines.reduce(
    (total, line) => total + Math.round(line.unitPrice * 100) * line.quantity,
    0,
  );
  const item: OrderResult = {
    id: input.idempotencyKey,
    flightId: input.flightId,
    seat: input.seat,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    lines,
    total: cents / 100,
  };
  state.orders.push({ item, fingerprint });
  return item;
}

function createAssistance(
  state: PreviewState,
  identity: Identity,
  input: AssistanceRequest,
  now: number,
): AssistanceResult {
  seatScope(identity, input);
  const fingerprint = JSON.stringify([identity.subject, input]);
  const existing = previous(state.assistance, input, fingerprint);
  if (existing) return existing;
  const item: AssistanceResult = {
    id: input.idempotencyKey,
    flightId: input.flightId,
    seat: input.seat,
    category: input.category,
    status: 'open',
    createdAt: new Date(now).toISOString(),
  };
  state.assistance.push({ item, fingerprint });
  return item;
}

function transition<
  S extends string,
  T extends { readonly id: string; readonly flightId: string; readonly status: S },
>(
  rows: { item: T; fingerprint: string }[],
  flightId: string,
  id: string,
  status: S,
  transitions: Record<S, readonly S[]>,
): T {
  const row = rows.find(({ item }) => item.id === id && item.flightId === flightId);
  if (!row) throw new PreviewError(404, 'OPERATION_NOT_FOUND');
  if (row.item.status === status) return row.item;
  if (!transitions[row.item.status].includes(status))
    throw new PreviewError(409, 'INVALID_STATUS_TRANSITION');
  row.item = { ...row.item, status };
  return row.item;
}

function operationList(state: PreviewState, flightId: string, seat?: string) {
  const visible = <
    T extends { readonly flightId: string; readonly seat: string; readonly createdAt: string },
  >(
    rows: readonly { readonly item: T }[],
  ): T[] =>
    rows
      .map(({ item }) => item)
      .filter((item) => item.flightId === flightId && (!seat || item.seat === seat))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { orders: visible(state.orders), assistance: visible(state.assistance) };
}

function requireTelemetry(
  flight: FlightRecord,
  telemetry: FlightTelemetry,
  now: number,
): FlightTelemetry {
  if (flight.flightNumber.replace(/\s/g, '') !== telemetry.flightNumber.replace(/\s/g, '')) {
    throw new PreviewError(403, 'FLIGHT_MISMATCH');
  }
  const observed = Date.parse(telemetry.timestamp);
  if (observed > now + 30_000) throw new PreviewError(422, 'FUTURE_TELEMETRY');
  return {
    ...telemetry,
    flightNumber: flight.flightNumber,
    timestamp: new Date(observed).toISOString(),
  };
}

function view(
  state: PreviewState,
  route: string,
  identity: Identity,
  query: URLSearchParams,
  now: number,
): Reply {
  switch (route) {
    case '/flight':
      return { status: 200, data: snapshot(state, selectFlight(identity, query), now) };
    case '/catalog':
      return { status: 200, data: { items: state.catalog } };
    case '/menu':
      return {
        status: 200,
        data: { items: state.menu.filter((entry) => identity.role === 'admin' || entry.available) },
      };
    case '/operations':
      authorize(identity, ['passenger', 'crew', 'admin']);
      return {
        status: 200,
        data: operationList(
          state,
          selectFlight(identity, query),
          identity.role === 'passenger' ? identity.seat : undefined,
        ),
      };
    case '/flights':
      authorize(identity, ['admin']);
      return { status: 200, data: { items: state.flights } };
    default:
      throw new PreviewError(404, 'ROUTE_NOT_FOUND');
  }
}

function submit(
  state: PreviewState,
  route: string,
  identity: Identity,
  query: URLSearchParams,
  value: unknown,
  now: number,
): Reply {
  switch (route) {
    case '/orders':
      authorize(identity, ['passenger']);
      flightById(state, identity.flightId);
      return {
        status: 202,
        data: createOrder(state, identity, validate(orderRequestSchema, value), now),
      };
    case '/assistance':
      authorize(identity, ['passenger']);
      flightById(state, identity.flightId);
      return {
        status: 202,
        data: createAssistance(state, identity, validate(assistanceRequestSchema, value), now),
      };
    case '/assistant':
      authorize(identity, ['passenger']);
      return {
        status: 200,
        data: previewAssistant(
          validate(assistantRequestSchema, value),
          snapshot(state, identity.flightId, now),
        ),
      };
    case '/simulator/advance': {
      const id = selectFlight(identity, query);
      const current = simulationFor(state, id, now);
      flightById(state, id);
      upsert(state.simulations, {
        ...current,
        advances: (current.advances + 1) % previewCycleSteps,
        source: undefined,
      });
      return { status: 200, data: snapshot(state, id, now) };
    }
    case '/telemetry': {
      authorize(identity, ['telemetry']);
      const flight = flightById(state, identity.flightId);
      const telemetry = requireTelemetry(flight, validate(flightTelemetrySchema, value), now);
      const current = simulationFor(state, flight.id, now);
      const accepted =
        !current.source || Date.parse(current.source.timestamp) < Date.parse(telemetry.timestamp);
      if (accepted) upsert(state.simulations, { ...current, source: telemetry });
      return { status: 202, data: { accepted } };
    }
    case '/realtime/tickets':
      authorize(identity, ['passenger']);
      throw new PreviewError(503, 'REALTIME_DISABLED');
    default:
      throw new PreviewError(404, 'ROUTE_NOT_FOUND');
  }
}

function edit(
  state: PreviewState,
  method: string,
  route: string,
  identity: Identity,
  query: URLSearchParams,
  value: unknown,
): Reply {
  const match = route.match(/^\/(orders|assistance|flights|catalog|menu)\/([^/]+)$/);
  if (!match) throw new PreviewError(404, 'ROUTE_NOT_FOUND');
  const [, entity, rawId] = match;
  if (method === 'PATCH' && (entity === 'orders' || entity === 'assistance')) {
    authorize(identity, ['crew', 'admin']);
    const id = validate(z.uuid(), rawId);
    const flightId = selectFlight(identity, query);
    const item =
      entity === 'orders'
        ? transition(
            state.orders,
            flightId,
            id,
            validate(orderUpdateSchema, value).status,
            orderTransitions,
          )
        : transition(
            state.assistance,
            flightId,
            id,
            validate(assistanceUpdateSchema, value).status,
            assistanceTransitions,
          );
    return { status: 200, data: item };
  }
  if (method === 'PUT') {
    authorize(identity, ['admin']);
    const id = validate(identifierSchema, rawId);
    if (entity === 'flights') {
      const flight = upsert(state.flights, content(flightRecordSchema, value, id));
      if (!state.simulations.some((simulation) => simulation.id === id)) {
        state.simulations.push({ id, startedAt: Date.now(), advances: 0 });
      }
      return { status: 200, data: flight };
    }
    if (entity === 'catalog') {
      return { status: 200, data: upsert(state.catalog, content(catalogItemSchema, value, id)) };
    }
    if (entity === 'menu') {
      return { status: 200, data: upsert(state.menu, content(menuItemSchema, value, id)) };
    }
  }
  throw new PreviewError(404, 'ROUTE_NOT_FOUND');
}

export class PreviewApi {
  constructor(private readonly storage?: PreviewStorage) {}

  async request(
    method: string,
    path: string,
    value: unknown,
    identity: Identity | null,
  ): Promise<Reply> {
    try {
      const url = new URL(path, 'https://openife.invalid');
      const route = url.pathname.replace(/\/$/, '') || '/';
      if (method === 'OPTIONS') return { status: 204, data: undefined };
      if (method === 'GET' && route === '/health')
        return { status: 200, data: { status: 'ok', mode: 'demo' } };
      if (method === 'POST' && route === '/session') {
        const { role, seat } = validate(sessionRequestSchema, value);
        return {
          status: 200,
          data: { token: 'preview-' + crypto.randomUUID(), identity: previewIdentity(role, seat) },
        };
      }
      if (!identity) throw new PreviewError(401, 'SESSION_REQUIRED');
      if (method === 'GET' && route === '/session') return { status: 200, data: { identity } };

      const execute = (): Reply => {
        const now = Date.now();
        const storage = this.storage ?? globalThis.localStorage;
        const state = this.read(storage, now);
        if (method === 'GET') return view(state, route, identity, url.searchParams, now);
        const result =
          method === 'POST'
            ? submit(state, route, identity, url.searchParams, value, now)
            : edit(state, method, route, identity, url.searchParams, value);
        if (route !== '/assistant') storage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(state));
        return result;
      };
      if (globalThis.navigator?.locks && !this.storage) {
        return await navigator.locks.request(PREVIEW_STORAGE_KEY, execute);
      }
      return execute();
    } catch (error) {
      const failure =
        error instanceof PreviewError
          ? error
          : new PreviewError(503, 'PREVIEW_STORAGE_UNAVAILABLE');
      return {
        status: failure.status,
        data: { code: failure.code, issues: failure.issues, requestId: crypto.randomUUID() },
      };
    }
  }

  private read(storage: PreviewStorage, now: number): PreviewState {
    const raw = storage.getItem(PREVIEW_STORAGE_KEY);
    if (raw !== null) {
      try {
        return stateSchema.parse(JSON.parse(raw));
      } catch {
        throw new PreviewError(503, 'PREVIEW_DATA_INVALID');
      }
    }
    const seed: PreviewState = {
      flights: [previewFlight],
      menu: [...previewMenu],
      catalog: [...previewCatalog],
      orders: [],
      assistance: [],
      simulations: [{ id: previewFlight.id, startedAt: now, advances: 0 }],
    };
    storage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }
}
