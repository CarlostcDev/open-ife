import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { ApiResponse } from '../api.js';

export interface FrontendResponse extends ApiResponse {
  readonly isBase64Encoded?: boolean;
}

interface FrontendAsset {
  readonly etag?: string;
  readonly body?: Uint8Array;
}

type ReadAsset = (key: string, method: 'GET' | 'HEAD', etag?: string) => Promise<FrontendAsset>;

const maximumSize = 4 * 1024 * 1024;
const mime = new Map<string, readonly [string, boolean]>([
  ['.html', ['text/html; charset=utf-8', false]],
  ['.js', ['text/javascript; charset=utf-8', false]],
  ['.mjs', ['text/javascript; charset=utf-8', false]],
  ['.css', ['text/css; charset=utf-8', false]],
  ['.json', ['application/json; charset=utf-8', false]],
  ['.webmanifest', ['application/manifest+json; charset=utf-8', false]],
  ['.svg', ['image/svg+xml', false]],
  ['.png', ['image/png', true]],
  ['.ico', ['image/x-icon', true]],
  ['.webp', ['image/webp', true]],
  ['.jpg', ['image/jpeg', true]],
  ['.jpeg', ['image/jpeg', true]],
  ['.woff', ['font/woff', true]],
  ['.woff2', ['font/woff2', true]],
  ['.wasm', ['application/wasm', true]],
]);

const publicDocuments = new Set(['index.html', 'openife.config.json', 'ngsw.json']);

function headers(cache: string): Record<string, string> {
  return {
    'cache-control': cache,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(self), microphone=(self), geolocation=()',
  };
}

function errorResponse(statusCode: number, code: string): FrontendResponse {
  return {
    statusCode,
    headers: { ...headers('no-store'), 'content-type': 'text/plain; charset=utf-8' },
    body: code,
  };
}

function assetKey(path: string): string | undefined {
  const relative = path.replace(/^\/app(?:\/|$)/, '').replace(/\/$/, '');
  const segments = relative ? relative.split('/') : [];
  if (segments.some((segment) => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/.test(segment)))
    return undefined;
  const panel = segments[0] === 'crew' || segments[0] === 'admin' ? segments.shift() + '/' : '';
  if (segments.slice(0, -1).some((segment) => segment.includes('.'))) return undefined;
  const basename = segments.at(-1);
  if (!basename || !basename.includes('.')) return panel + 'index.html';
  return panel + segments.join('/');
}

const immutable =
  /(?:^(?:main|chunk|styles)-[A-Za-z0-9_-]{8}\.(?:js|css)$|^media\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.woff2?$)/;

export function serveFrontend(read: ReadAsset) {
  return async (
    method: string,
    path: string,
    requestHeaders: Record<string, string | undefined>,
    requestId: string,
  ): Promise<FrontendResponse> => {
    if (method !== 'GET' && method !== 'HEAD') {
      const response = errorResponse(405, 'METHOD_NOT_ALLOWED');
      return { ...response, headers: { ...response.headers, allow: 'GET, HEAD' } };
    }

    const key = assetKey(path);
    if (!key || key.length > 1000) return errorResponse(404, 'ASSET_NOT_FOUND');
    const extension = key.slice(key.lastIndexOf('.'));
    const type = mime.get(extension);
    if (!type) return errorResponse(404, 'ASSET_NOT_FOUND');

    const name = key.replace(/^(crew|admin)\//, '');
    if ((extension === '.html' || extension === '.json') && !publicDocuments.has(name)) {
      return errorResponse(404, 'ASSET_NOT_FOUND');
    }
    const caching = headers(
      immutable.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache',
    );
    const [contentType, binary] = type;
    const etag = Object.entries(requestHeaders).find(
      ([header]) => header.toLowerCase() === 'if-none-match',
    )?.[1];
    const responseHeaders = { ...caching, 'content-type': contentType };
    try {
      const asset = await read(key, method, etag && etag.length <= 1024 ? etag : undefined);
      return {
        statusCode: 200,
        headers: {
          ...responseHeaders,
          ...(asset.etag ? { etag: asset.etag } : {}),
        },
        body:
          method === 'HEAD' || !asset.body
            ? ''
            : Buffer.from(asset.body).toString(binary ? 'base64' : 'utf8'),
        isBase64Encoded: method === 'GET' && binary,
      };
    } catch (error) {
      const aws = error as { name?: string; $metadata?: { httpStatusCode?: number } } | undefined;
      if (aws?.$metadata?.httpStatusCode === 304 || aws?.name === 'NotModified') {
        return { statusCode: 304, headers: caching, body: '' };
      }
      if (aws?.$metadata?.httpStatusCode === 404 || aws?.name === 'NoSuchKey') {
        return errorResponse(404, 'ASSET_NOT_FOUND');
      }
      console.error(
        JSON.stringify({ requestId, error: aws?.name ?? 'Unknown', source: 'frontend' }),
      );
      return errorResponse(502, 'FRONTEND_UNAVAILABLE');
    }
  };
}

export function s3Frontend(bucket: string): ReturnType<typeof serveFrontend> {
  const s3 = new S3Client({});
  return serveFrontend(async (key, method, etag) => {
    const input = { Bucket: bucket, Key: key, IfNoneMatch: etag };
    if (method === 'HEAD') {
      const result = await s3.send(new HeadObjectCommand(input));
      return { etag: result.ETag };
    }

    const result = await s3.send(new GetObjectCommand(input));
    if (!result.Body || result.ContentLength === undefined || result.ContentLength > maximumSize) {
      if (result.Body && 'destroy' in result.Body) result.Body.destroy();
      throw new Error('InvalidFrontendObject');
    }
    return { etag: result.ETag, body: await result.Body.transformToByteArray() };
  });
}
