import { createApi, type ApiResponse } from '../api.js';
import { requireEnv } from '../errors.js';
import { geminiAssistant } from '../features/assistant.js';
import { S3Catalog } from '../features/content.js';
import { s3Frontend, type FrontendResponse } from '../features/frontend.js';
import { productionAuth, productionOrigin, productionStore } from '../runtime.js';

interface ApiEvent {
  readonly httpMethod: string;
  readonly path: string;
  readonly headers?: Record<string, string | undefined> | null;
  readonly queryStringParameters?: Record<string, string | undefined> | null;
  readonly body?: string | null;
  readonly isBase64Encoded?: boolean;
  readonly requestContext: { readonly requestId: string };
}

let application: ReturnType<typeof createApi> | undefined;
let frontend: ReturnType<typeof s3Frontend> | undefined;

export async function handler(event: ApiEvent): Promise<ApiResponse | FrontendResponse> {
  const frontendBucket = process.env['FRONTEND_BUCKET'];
  if (frontendBucket && /^\/app(?:\/|$)/.test(event.path)) {
    frontend ??= s3Frontend(frontendBucket);
    return frontend(
      event.httpMethod,
      event.path,
      event.headers ?? {},
      event.requestContext.requestId,
    );
  }

  application ??= createApi({
    store: productionStore(),
    catalog: new S3Catalog(requireEnv('CATALOG_BUCKET')),
    authenticate: productionAuth,
    assistant: geminiAssistant,
    allowsOrigin: productionOrigin,
    websockets: process.env['WS_AVAILABLE'] !== 'false',
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(event.queryStringParameters ?? {})) {
    if (value !== undefined) query.append(key, value);
  }
  return application({
    method: event.httpMethod,
    path: event.path,
    headers: event.headers ?? {},
    query,
    body:
      event.body && event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : (event.body ?? undefined),
    requestId: event.requestContext.requestId,
  });
}
