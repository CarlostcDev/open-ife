import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(code);
  }
}

export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues.map(({ path, code }) => ({ path, code })),
    );
  }
  return parsed.data;
}

export function parseJson(raw?: string): unknown {
  if (!raw) return {};
  if (Buffer.byteLength(raw, 'utf8') > 65536) throw new HttpError(413, 'PAYLOAD_TOO_LARGE');
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, 'INVALID_JSON');
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new HttpError(503, 'SERVICE_NOT_CONFIGURED');
  return value;
}

export function httpsAddress(value: string): URL {
  const address = new URL(value);
  if (address.protocol !== 'https:' || address.username || address.password || address.hash) {
    throw new HttpError(503, 'INVALID_SERVICE_CONFIGURATION');
  }
  return address;
}
