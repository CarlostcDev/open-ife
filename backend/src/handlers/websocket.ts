import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import { HttpError } from '../errors.js';
import { Realtime, type SocketSender } from '../features/realtime.js';
import { productionOrigin, productionStore } from '../runtime.js';

interface WebSocketEvent {
  readonly requestContext: {
    readonly connectionId: string;
    readonly domainName: string;
    readonly stage: string;
    readonly routeKey: string;
    readonly requestId: string;
  };
  readonly headers?: Record<string, string | undefined> | null;
  readonly queryStringParameters?: { readonly ticket?: string } | null;
  readonly body?: string | null;
  readonly isBase64Encoded?: boolean;
}

export async function handler(event: WebSocketEvent): Promise<{ statusCode: number }> {
  const context = event.requestContext;
  const realtime = new Realtime(productionStore());
  if (!/^[\w=+-]{1,128}$/.test(context.connectionId)) return { statusCode: 400 };
  let send: SocketSender | undefined;

  try {
    if (context.routeKey === '$connect') {
      const origin = Object.entries(event.headers ?? {}).find(
        ([name]) => name.toLowerCase() === 'origin',
      )?.[1];
      if (origin && !productionOrigin(origin)) return { statusCode: 403 };
      await realtime.connect(context.connectionId, event.queryStringParameters?.ticket);
      return { statusCode: 200 };
    }
    if (context.routeKey === '$disconnect') {
      await realtime.disconnect(context.connectionId);
      return { statusCode: 200 };
    }
    if (
      !/^[a-z0-9]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com(?:\.cn)?$/.test(context.domainName) ||
      !/^[a-zA-Z0-9_-]+$/.test(context.stage)
    )
      return { statusCode: 400 };
    const callback = new ApiGatewayManagementApiClient({
      endpoint: 'https://' + context.domainName + '/' + context.stage,
    });
    send = async (id, message) => {
      try {
        await callback.send(
          new PostToConnectionCommand({
            ConnectionId: id,
            Data: Buffer.from(JSON.stringify(message)),
          }),
        );
      } catch (error) {
        if (!(error instanceof Error && error.name === 'GoneException')) throw error;
        await realtime.disconnect(id);
        throw new HttpError(409, 'PEER_OFFLINE');
      }
    };
    if (event.isBase64Encoded) throw new HttpError(400, 'TEXT_REQUIRED');
    await realtime.signal(context.connectionId, event.body ?? undefined, send);
    return { statusCode: 200 };
  } catch (error) {
    const failure = error instanceof HttpError ? error : new HttpError(500, 'UNEXPECTED_ERROR');
    if (!(error instanceof HttpError))
      console.error(
        JSON.stringify({ requestId: context.requestId, error: 'Socket operation failed' }),
      );
    if (send) {
      await send(context.connectionId, { type: 'error', code: failure.code }).catch(
        () => undefined,
      );
      return { statusCode: 200 };
    }
    return { statusCode: failure.status };
  }
}
