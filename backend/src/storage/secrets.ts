import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { HttpError } from '../errors.js';

const client = new SecretsManagerClient({});
const cached = new Map<string, { readonly expiresAt: number; readonly value: string }>();

export async function readSecret(arn: string, field: string): Promise<string> {
  const key = arn + ':' + field;
  const previous = cached.get(key);
  if (previous && previous.expiresAt > Date.now()) return previous.value;
  const result = await client.send(new GetSecretValueCommand({ SecretId: arn }));
  const secret = result.SecretString?.trim();
  if (!secret) throw new HttpError(503, 'SERVICE_SECRET_UNAVAILABLE');
  let value: unknown = secret;
  if (secret.startsWith('{')) {
    const fields = JSON.parse(secret) as Record<string, unknown>;
    value = fields[field];
  }
  if (typeof value !== 'string' || value.length < 1)
    throw new HttpError(503, 'SERVICE_SECRET_UNAVAILABLE');
  cached.set(key, { value, expiresAt: Date.now() + 300000 });
  return value;
}
