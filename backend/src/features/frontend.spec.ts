import { describe, expect, it, vi } from 'vitest';
import { serveFrontend } from './frontend.js';

describe('S3 frontend response', () => {
  const asset = { body: Buffer.from('OpenIFE'), etag: '"edition"' };

  it('resolves Angular routes to their own application shells', async () => {
    const read = vi.fn(async () => asset);
    const serve = serveFrontend(read);
    for (const [path, key] of [
      ['/app', 'index.html'],
      ['/app/entertainment/film', 'index.html'],
      ['/app/crew/', 'crew/index.html'],
      ['/app/admin/catalog', 'admin/index.html'],
    ]) {
      const result = await serve('GET', path, {}, 'req');
      expect(read).toHaveBeenLastCalledWith(key, 'GET', undefined);
      expect(result.statusCode).toBe(200);
      expect(result.headers['cache-control']).toBe('no-cache');
      expect(result.headers['content-type']).toMatch(/^text\/html/);
    }
  });

  it('requires safe paths, methods, and supported asset names', async () => {
    const read = vi.fn(async () => asset);
    const serve = serveFrontend(read);
    for (const path of [
      '/app/crew/../admin/index.html',
      '/app/%2e%2e/index.html',
      '/app/crew//index.html',
      '/app/crew/index.html/chunk.js',
      '/app/secrets.json',
      '/app/crew/deploy.zip',
    ]) {
      expect((await serve('GET', path, {}, 'req')).statusCode).toBe(404);
    }
    expect(await serve('PUT', '/app/index.html', {}, 'req')).toMatchObject({
      statusCode: 405,
      headers: { allow: 'GET, HEAD' },
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('uses base64 only for binary files and immutable caching for hashed bundles', async () => {
    const read = vi.fn(async () => asset);
    const serve = serveFrontend(read);
    const font = await serve('GET', '/app/crew/media/manrope-IO744TMV.woff2', {}, 'req');
    expect(font).toMatchObject({
      body: asset.body.toString('base64'),
      isBase64Encoded: true,
      headers: {
        'cache-control': 'public, max-age=31536000, immutable',
        'content-type': 'font/woff2',
      },
    });
    const config = await serve('GET', '/app/admin/openife.config.json', {}, 'req');
    expect(config).toMatchObject({
      body: 'OpenIFE',
      isBase64Encoded: false,
      headers: { 'cache-control': 'no-cache', 'content-type': 'application/json; charset=utf-8' },
    });
    const head = await serve('HEAD', '/app/index.html', { 'If-None-Match': '"old"' }, 'req');
    expect(head).toMatchObject({ body: '', headers: { etag: asset.etag }, isBase64Encoded: false });
    expect(read).toHaveBeenLastCalledWith('index.html', 'HEAD', '"old"');
  });

  it('returns 304 for a matching object and does not redirect missing assets to the shell', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce({ $metadata: { httpStatusCode: 304 } })
      .mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } });
    const serve = serveFrontend(read);
    expect(await serve('GET', '/app/crew/', { 'If-None-Match': asset.etag }, 'req')).toMatchObject({
      statusCode: 304,
      body: '',
    });
    expect(await serve('GET', '/app/crew/chunk-12345678.js', {}, 'req')).toMatchObject({
      statusCode: 404,
      body: 'ASSET_NOT_FOUND',
    });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
