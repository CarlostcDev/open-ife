export interface ApiEvent { readonly body?: string | null; readonly requestContext: { readonly requestId: string }; }
export interface ApiResponse { readonly statusCode: number; readonly headers: Record<string, string>; readonly body: string; }

export function response(statusCode: number, body: unknown): ApiResponse {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': process.env.ALLOWED_ORIGIN ?? '*',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-content-type-options': 'nosniff',
    },
    body: JSON.stringify(body),
  };
}

export function parseBody(event: ApiEvent): unknown {
  if (!event.body) return {};
  try { return JSON.parse(event.body) as unknown; } catch { throw new Error('INVALID_JSON'); }
}
