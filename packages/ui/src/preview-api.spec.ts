import { describe, expect, it, vi } from 'vitest';
import {
  assistanceResultSchema,
  flightResponseSchema,
  operationsResponseSchema,
  orderResultSchema,
  sessionResponseSchema,
} from '../../contracts/src/index';
import { PreviewApi } from './preview-api';
import { previewFlight, previewIdentity } from './preview-seeds';

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe('PreviewApi', () => {
  it('issues a local seat session and simulates movement without a server', async () => {
    const api = new PreviewApi(createStorage());
    const response = await api.request(
      'POST',
      '/session',
      { role: 'passenger', seat: '14B' },
      null,
    );
    const { identity } = sessionResponseSchema.parse(response.data);
    expect(identity).toMatchObject({ flightId: 'OI318', seat: '14B', displayName: 'Bruno' });
    const initial = flightResponseSchema.parse(
      (await api.request('GET', '/flight', undefined, identity)).data,
    );
    const advance = flightResponseSchema.parse(
      (await api.request('POST', '/simulator/advance', {}, identity)).data,
    );
    expect(advance.flight.coordinates).not.toEqual(initial.flight.coordinates);
    expect(advance.telemetrySource).toBe('demo');
    const answer = await api.request(
      'POST',
      '/assistant',
      { locale: 'EN', question: 'When do we land?' },
      identity,
    );
    expect(answer.data).toEqual({ answer: 'Scheduled arrival · Reikiavik 13:12', source: 'demo' });
  });

  it('persists passenger orders and assistance with seat scope and transitions', async () => {
    const storage = createStorage();
    const passenger = previewIdentity('passenger', '14A');
    const otherPassenger = previewIdentity('passenger', '14B');
    const crew = previewIdentity('crew');
    const passengerApi = new PreviewApi(storage);
    const crewApi = new PreviewApi(storage);
    const order = {
      flightId: 'OI318',
      seat: '14A',
      idempotencyKey: crypto.randomUUID(),
      lines: [{ productId: 'bowl', quantity: 2 }],
    };
    const ordered = await passengerApi.request('POST', '/orders', order, passenger);
    expect(ordered.status).toBe(202);
    expect(orderResultSchema.parse(ordered.data)).toMatchObject({
      id: order.idempotencyKey,
      total: 24,
      status: 'pending',
    });
    const replay = await passengerApi.request('POST', '/orders', order, passenger);
    expect(replay.data).toEqual(ordered.data);
    const conflict = await passengerApi.request(
      'POST',
      '/orders',
      { ...order, lines: [{ productId: 'bowl', quantity: 1 }] },
      passenger,
    );
    expect(conflict).toMatchObject({ status: 409, data: { code: 'IDEMPOTENCY_CONFLICT' } });

    const assistance = {
      flightId: 'OI318',
      seat: '14A',
      idempotencyKey: crypto.randomUUID(),
      category: 'general',
    };
    const assistanceReply = await passengerApi.request(
      'POST',
      '/assistance',
      assistance,
      passenger,
    );
    expect(assistanceResultSchema.parse(assistanceReply.data).status).toBe('open');
    const crewList = operationsResponseSchema.parse(
      (await crewApi.request('GET', '/operations', undefined, crew)).data,
    );
    expect(crewList.orders).toHaveLength(1);
    expect(crewList.assistance).toHaveLength(1);
    const otherList = await passengerApi.request('GET', '/operations', undefined, otherPassenger);
    expect(otherList.data).toEqual({ orders: [], assistance: [] });
    const forbidden = await passengerApi.request('POST', '/orders', order, otherPassenger);
    expect(forbidden.status).toBe(403);

    const path = '/orders/' + order.idempotencyKey;
    expect(
      (await crewApi.request('PATCH', path, { status: 'fulfilled' }, crew)).data,
    ).toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
    expect((await crewApi.request('PATCH', path, { status: 'accepted' }, crew)).status).toBe(200);
    expect((await crewApi.request('PATCH', path, { status: 'fulfilled' }, crew)).status).toBe(200);
    const completed = await passengerApi.request('GET', '/operations', undefined, passenger);
    expect(operationsResponseSchema.parse(completed.data).orders[0].status).toBe('fulfilled');
  });

  it('restarts the simulated route across a long-lived browser session', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    try {
      const api = new PreviewApi(createStorage());
      const passenger = previewIdentity('passenger');
      const start = await api.request('GET', '/flight', undefined, passenger);
      expect(flightResponseSchema.parse(start.data).flight.progress).toBe(62);
      now.mockReturnValue(1_800_000_000_000 + 45 * 60_000);
      const later = await api.request('GET', '/flight', undefined, passenger);
      const moved = await api.request('POST', '/simulator/advance', {}, passenger);
      const laterProgress = flightResponseSchema.parse(later.data).flight.progress;
      expect(laterProgress).toBeLessThan(100);
      expect(flightResponseSchema.parse(moved.data).flight.progress).toBe((laterProgress ?? 0) + 1);
    } finally {
      now.mockRestore();
    }
  });

  it('persists administrative changes and scopes protected requests', async () => {
    const storage = createStorage();
    const api = new PreviewApi(storage);
    const admin = previewIdentity('admin');
    const passenger = previewIdentity('passenger');
    const tea = {
      name: 'Té',
      description: 'Verde',
      price: 2.45,
      category: 'Bebidas',
      available: true,
    };
    expect((await api.request('GET', '/flights', undefined, passenger)).status).toBe(403);
    expect((await api.request('PUT', '/menu/tea', tea, admin)).status).toBe(200);
    expect(
      (await new PreviewApi(storage).request('GET', '/menu', undefined, passenger)).data,
    ).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ id: 'tea', price: 2.45 })]),
    });

    const london = {
      ...previewFlight,
      id: 'OI411',
      flightNumber: 'OI 411',
      destination: 'Londres',
      destinationCode: 'LHR',
    };
    expect((await api.request('PUT', '/flights/OI411', london, admin)).status).toBe(200);
    expect((await api.request('GET', '/flight?flightId=OI411', undefined, passenger)).status).toBe(
      403,
    );
    const updated = await api.request('GET', '/flight?flightId=OI411', undefined, admin);
    expect(flightResponseSchema.parse(updated.data).flight.destination).toBe('Londres');
    expect((await api.request('GET', '/flight', undefined, null)).status).toBe(401);
  });
});
