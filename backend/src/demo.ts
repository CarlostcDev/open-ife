import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { createApi } from './api.js';
import { createDemoAuth } from './auth.js';
import { HttpError } from './errors.js';
import { demoAssistant } from './features/assistant.js';
import { initializeDemo, LocalCatalog } from './features/content.js';
import { Realtime, type SocketSender } from './features/realtime.js';
import { FileStore } from './storage/file-store.js';

export interface DemoConfig {
  readonly port: number;
  readonly dataFile?: string;
}

function localOrigin(origin: string): boolean {
  return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin);
}

function assertLocal(request: IncomingMessage): void {
  const { host, origin } = request.headers;
  if (!host || !localOrigin('http://' + host) || (origin && !localOrigin(origin)))
    throw new HttpError(403, 'ORIGIN_FORBIDDEN');
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > 65536) {
      request.resume();
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function startDemo(
  config: DemoConfig,
): Promise<{ port: number; close: () => Promise<void> }> {
  const store = await FileStore.open(config.dataFile);
  await initializeDemo(store);
  const { authenticate, issue } = createDemoAuth();
  const api = createApi({
    store,
    authenticate,
    demoSession: issue,
    catalog: new LocalCatalog(store),
    assistant: demoAssistant,
    allowsOrigin: localOrigin,
    websockets: true,
  });
  const realtime = new Realtime(store);
  const connections = new Map<string, WebSocket>();
  const send: SocketSender = async (id, value) => {
    const client = connections.get(id);
    if (!client || client.readyState !== WebSocket.OPEN) throw new HttpError(409, 'PEER_OFFLINE');
    client.send(JSON.stringify(value));
  };
  const server = createServer(
    { headersTimeout: 5000, requestTimeout: 12000 },
    async (request, response) => {
      const requestId = randomUUID();
      try {
        assertLocal(request);
        const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
        const result = await api({
          method: request.method ?? 'GET',
          path: requestUrl.pathname.replace(/^\/api(?=\/|$)/, ''),
          query: requestUrl.searchParams,
          headers: Object.fromEntries(
            Object.entries(request.headers).map(([name, value]) => [
              name,
              Array.isArray(value) ? value.join(',') : value,
            ]),
          ),
          body: await bodyOf(request),
          requestId,
        });
        response.writeHead(result.statusCode, result.headers).end(result.body);
      } catch (error) {
        const failure = error instanceof HttpError ? error : new HttpError(500, 'UNEXPECTED_ERROR');
        response
          .writeHead(failure.status, { 'content-type': 'application/json' })
          .end(JSON.stringify({ code: failure.code, requestId }));
      }
    },
  );
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 });
  server.on('upgrade', async (request, socket, head) => {
    const connectionId = randomUUID();
    const onSocketError = (): void => {
      socket.destroy();
    };
    socket.on('error', onSocketError);
    try {
      const address = new URL(request.url ?? '/', 'http://127.0.0.1');
      assertLocal(request);
      if (address.pathname !== '/realtime') throw new HttpError(404, 'ROUTE_NOT_FOUND');
      await realtime.connect(connectionId, address.searchParams.get('ticket') ?? undefined);
      if (socket.destroyed) {
        await realtime.disconnect(connectionId);
        return;
      }
      sockets.handleUpgrade(request, socket, head, (client) => {
        socket.off('error', onSocketError);
        connections.set(connectionId, client);
        let pending: Promise<void> = Promise.resolve();
        client.on('error', () => client.close());
        client.on('close', () => {
          connections.delete(connectionId);
          void realtime.disconnect(connectionId).catch(() => undefined);
        });
        client.on('message', (message, binary) => {
          pending = pending
            .then(async () => {
              if (binary) throw new HttpError(400, 'TEXT_REQUIRED');
              await realtime.signal(connectionId, message.toString(), send);
            })
            .catch(async (error: unknown) => {
              await send(connectionId, {
                type: 'error',
                code: error instanceof HttpError ? error.code : 'UNEXPECTED_ERROR',
              }).catch(() => undefined);
            });
        });
      });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      socket.end(
        'HTTP/1.1 ' +
          status +
          ' Request rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      );
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      for (const client of connections.values()) client.terminate();
      sockets.close();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
