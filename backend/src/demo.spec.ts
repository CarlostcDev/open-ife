import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { sessionResponseSchema, type Identity } from '../../packages/contracts/src/index.js';
import { startDemo } from './demo.js';

let server: Awaited<ReturnType<typeof startDemo>> | undefined;
let directory: string | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
  if (directory) {
    await rm(join(directory, 'state.json'), { force: true });
    await rmdir(directory);
  }
  directory = undefined;
});

function endpoint(path: string): string {
  if (!server) throw new Error('Demo server not available');
  return 'http://127.0.0.1:' + server.port + '/api' + path;
}

async function request(
  path: string,
  method = 'GET',
  token?: string,
  value?: unknown,
): Promise<Response> {
  return fetch(endpoint(path), {
    method,
    headers: {
      ...(value === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
}

async function login(role: Identity['role'], seat?: string): Promise<string> {
  const response = await request('/session', 'POST', undefined, { role, seat });
  expect(response.status).toBe(200);
  return sessionResponseSchema.parse(await response.json()).token;
}

describe('OpenIFE local API', () => {
  it('shares persisted passenger requests with crew and enforces roles, seats and idempotency', async () => {
    directory = await mkdtemp(join(tmpdir(), 'openife-test-'));
    const dataFile = join(directory, 'state.json');
    server = await startDemo({ port: 0, dataFile });
    const [ana, bruno, crew] = await Promise.all([
      login('passenger', '14A'),
      login('passenger', '14B'),
      login('crew'),
    ]);
    const id = randomUUID();
    const order = {
      idempotencyKey: id,
      seat: '14A',
      flightId: 'OI318',
      lines: [{ productId: 'bowl', quantity: 2 }],
    };

    expect((await request('/operations')).status).toBe(401);
    expect((await request('/orders', 'POST', bruno, order)).status).toBe(403);
    expect((await request('/orders', 'POST', crew, order)).status).toBe(403);
    const duplicates = await Promise.all([
      request('/orders', 'POST', ana, order),
      request('/orders', 'POST', ana, order),
    ]);
    for (const response of duplicates) {
      expect(response.status).toBe(202);
      expect(await response.json()).toMatchObject({
        id,
        total: 24,
        status: 'pending',
        seat: '14A',
      });
    }
    expect(
      (
        await request('/orders', 'POST', ana, {
          ...order,
          lines: [{ productId: 'bowl', quantity: 1 }],
        })
      ).status,
    ).toBe(409);

    const assistanceId = randomUUID();
    const assistance = {
      idempotencyKey: assistanceId,
      seat: '14A',
      flightId: 'OI318',
      category: 'general',
    };
    expect(await (await request('/assistance', 'POST', ana, assistance)).json()).toMatchObject({
      id: assistanceId,
      status: 'open',
    });
    expect(await (await request('/operations', 'GET', bruno)).json()).toEqual({
      orders: [],
      assistance: [],
    });
    expect(await (await request('/operations', 'GET', crew)).json()).toMatchObject({
      orders: [{ id }],
      assistance: [{ id: assistanceId }],
    });
    expect((await request('/orders/' + id, 'PATCH', ana, { status: 'accepted' })).status).toBe(403);
    expect((await request('/orders/' + id, 'PATCH', crew, { status: 'fulfilled' })).status).toBe(
      409,
    );
    expect(
      await (await request('/orders/' + id, 'PATCH', crew, { status: 'accepted' })).json(),
    ).toMatchObject({ status: 'accepted' });
    expect(
      await (
        await request('/assistance/' + assistanceId, 'PATCH', crew, { status: 'acknowledged' })
      ).json(),
    ).toMatchObject({ status: 'acknowledged' });

    await server.close();
    server = await startDemo({ port: 0, dataFile });
    const restoredCrew = await login('crew');
    expect(await (await request('/operations', 'GET', restoredCrew)).json()).toMatchObject({
      orders: [{ id, status: 'accepted' }],
      assistance: [{ id: assistanceId, status: 'acknowledged' }],
    });
  });

  it('validates access to telemetry, assistant and admin stores', async () => {
    server = await startDemo({ port: 0 });
    const [passenger, admin, telemetry] = await Promise.all([
      login('passenger'),
      login('admin'),
      login('telemetry'),
    ]);
    const flight = {
      flightNumber: 'OI318',
      timestamp: new Date().toISOString(),
      latitude: 56,
      longitude: -17,
      speedKph: 900,
      altitudeMeters: 10900,
      headingDegrees: 285,
    };
    expect((await request('/telemetry', 'POST', passenger, flight)).status).toBe(403);
    expect(await (await request('/telemetry', 'POST', telemetry, flight)).json()).toEqual({
      accepted: true,
    });
    expect(await (await request('/telemetry', 'POST', telemetry, flight)).json()).toEqual({
      accepted: false,
    });
    expect(await (await request('/flight', 'GET', passenger)).json()).toMatchObject({
      flight: { coordinates: [-17, 56] },
      telemetrySource: 'demo',
    });
    expect((await request('/flights', 'GET', passenger)).status).toBe(403);
    expect(await (await request('/flights', 'GET', admin)).json()).toMatchObject({
      items: [{ id: 'OI318' }],
    });
    expect(
      await (
        await request('/assistant', 'POST', passenger, {
          question: 'When do we land?',
          locale: 'EN',
        })
      ).json(),
    ).toMatchObject({ source: 'demo', answer: expect.stringContaining('Scheduled arrival') });
    const result = (await (await request('/catalog', 'GET', passenger)).json()) as {
      items: { streamUrl: string }[];
    };
    expect(new Set(result.items.map((item) => item.streamUrl)).size).toBeGreaterThan(1);
    const edited = {
      id: 'juice',
      name: 'Zumo',
      description: 'Prensado',
      price: 4.25,
      category: 'Bebidas',
      available: false,
    };
    expect((await request('/menu/juice', 'PUT', passenger, edited)).status).toBe(403);
    expect(await (await request('/menu/juice', 'PUT', admin, edited)).json()).toEqual(edited);
    expect(await (await request('/menu', 'GET', admin)).json()).toMatchObject({
      items: expect.arrayContaining([edited]),
    });
    expect(await (await request('/menu', 'GET', passenger)).json()).toMatchObject({
      items: expect.not.arrayContaining([edited]),
    });
  });

  it('consumes WebSocket tickets once and relays authenticated seat signals', async () => {
    server = await startDemo({ port: 0 });
    const [ana, bruno] = await Promise.all([login('passenger', '14A'), login('passenger', '14B')]);
    const address = 'ws://127.0.0.1:' + server.port + '/realtime?ticket=';
    const issue = async (token: string) => {
      const response = await request('/realtime/tickets', 'POST', token, {});
      expect(response.status).toBe(201);
      return ((await response.json()) as { ticket: string }).ticket;
    };

    const tickets = await Promise.all([issue(ana), issue(bruno)]);
    const first = new WebSocket(address + tickets[0]);
    const second = new WebSocket(address + tickets[1]);
    await Promise.all([once(first, 'open'), once(second, 'open')]);
    const sessionId = randomUUID();
    const received = once(second, 'message');
    first.send(
      JSON.stringify({
        action: 'signal',
        to: '14B',
        sessionId,
        signal: { type: 'invite', kind: 'audio' },
      }),
    );
    expect(JSON.parse(String((await received)[0]))).toEqual({
      type: 'signal',
      from: '14A',
      to: '14B',
      sessionId,
      signal: { type: 'invite', kind: 'audio' },
    });
    const replay = new WebSocket(address + tickets[0]);
    expect(String((await once(replay, 'error'))[0])).toContain('401');
  });
});
