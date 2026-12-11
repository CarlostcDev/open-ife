import { createCognitoAuth, createOidcAuth, type Authenticate } from './auth.js';
import { requireEnv } from './errors.js';
import { DynamoStore } from './storage/dynamo-store.js';

let store: DynamoStore | undefined;
let login: Authenticate | undefined;

export function productionStore(): DynamoStore {
  return (store ??= new DynamoStore(requireEnv('DATA_TABLE')));
}

export const productionAuth: Authenticate = (authorization) => {
  login ??= configureAuth();
  return login(authorization);
};

function configureAuth(): Authenticate {
  const issuer = requireEnv('AUTH_ISSUER');
  const jwks = process.env['AUTH_JWKS_URL'];
  const clientId = process.env['AUTH_COGNITO_CLIENT_ID'];
  if (!clientId) return createOidcAuth(issuer, requireEnv('AUTH_AUDIENCE'), jwks);

  return createCognitoAuth(
    issuer,
    clientId,
    async (subject) => {
      const row = await productionStore().get<Record<string, unknown>>({
        pk: 'IDENTITY#' + subject,
        sk: 'ASSIGNMENT',
      });
      return row?.value;
    },
    jwks,
  );
}

export function productionOrigin(origin: string): boolean {
  return (process.env['ALLOWED_ORIGIN'] ?? '').split(',').some((value) => value.trim() === origin);
}
