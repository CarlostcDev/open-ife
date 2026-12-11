import { createOidcAuth, type Authenticate } from './auth.js';
import { requireEnv } from './errors.js';
import { DynamoStore } from './storage/dynamo-store.js';

let store: DynamoStore | undefined;
let login: Authenticate | undefined;

export function productionStore(): DynamoStore {
  return (store ??= new DynamoStore(requireEnv('DATA_TABLE')));
}

export const productionAuth: Authenticate = (authorization) => {
  login ??= createOidcAuth(
    requireEnv('AUTH_ISSUER'),
    requireEnv('AUTH_AUDIENCE'),
    process.env['AUTH_JWKS_URL'],
  );
  return login(authorization);
};

export function productionOrigin(origin: string): boolean {
  return (process.env['ALLOWED_ORIGIN'] ?? '').split(',').some((value) => value.trim() === origin);
}
