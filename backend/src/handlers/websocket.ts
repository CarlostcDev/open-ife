import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';

interface WebSocketEvent { readonly requestContext: { readonly connectionId?: string; readonly domainName: string; readonly stage: string; }; readonly body?: string | null; }

export async function connect(): Promise<{ statusCode: number }> { return { statusCode: 200 }; }
export async function disconnect(): Promise<{ statusCode: number }> { return { statusCode: 200 }; }

export async function message(event: WebSocketEvent): Promise<{ statusCode: number }> {
  const connectionId = event.requestContext.connectionId;
  if (!connectionId) return { statusCode: 400 };
  const endpoint = `https://${event.requestContext.domainName}/${event.requestContext.stage}`;
  const client = new ApiGatewayManagementApiClient({ endpoint });
  await client.send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: new TextEncoder().encode(JSON.stringify({ type: 'ack', receivedAt: new Date().toISOString() })) }));
  return { statusCode: 200 };
}
