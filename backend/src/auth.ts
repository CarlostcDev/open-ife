import { randomBytes } from 'node:crypto';
import {
  createRemoteJWKSet,
  jwtVerify,
  SignJWT,
  type JWTPayload,
  type JWTVerifyOptions,
} from 'jose';
import { identitySchema, type Identity } from '../../packages/contracts/src/index.js';
import { HttpError, httpsAddress } from './errors.js';

export interface Principal extends Identity {
  readonly expiresAt: number;
}
export type Authenticate = (authorization: string | undefined) => Promise<Principal>;

const demoIssuer = 'openife-demo';
const demoFlight = 'OI318';

function extractToken(authorization: string | undefined): string {
  const matched = authorization?.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i);
  if (!matched) throw new HttpError(401, 'SESSION_REQUIRED');
  return matched[1];
}

function assignedPrincipal(assignment: unknown, expiresAt: number | undefined): Principal {
  const identity = identitySchema.safeParse(assignment);
  if (!identity.success || expiresAt === undefined) {
    throw new HttpError(403, 'INVALID_FLIGHT_ASSIGNMENT');
  }
  return { ...identity.data, expiresAt };
}

function principal(payload: JWTPayload): Principal {
  const name = payload['name'];
  return assignedPrincipal(
    {
      subject: payload.sub,
      role: payload['openife_role'],
      flightId: payload['openife_flight'],
      seat: payload['openife_seat'],
      displayName: typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : undefined,
    },
    payload.exp,
  );
}

export function authorize(principal: Principal, allowed: readonly Identity['role'][]): void {
  if (!allowed.includes(principal.role)) throw new HttpError(403, 'ROLE_FORBIDDEN');
}

export function createOidcAuth(
  issuer: string,
  audience: string,
  explicitJwks?: string,
): Authenticate {
  const verify = tokenVerifier(
    issuer,
    {
      audience,
      algorithms: ['RS256', 'ES256', 'PS256', 'EdDSA'],
    },
    explicitJwks,
  );
  return async (authorization) => principal(await verify(authorization));
}

export function createCognitoAuth(
  issuer: string,
  clientId: string,
  readAssignment: (subject: string) => Promise<Record<string, unknown> | undefined>,
  explicitJwks?: string,
): Authenticate {
  const verify = tokenVerifier(issuer, { algorithms: ['RS256'] }, explicitJwks);
  return async (authorization) => {
    const payload = await verify(authorization);
    if (payload['token_use'] !== 'access' || payload['client_id'] !== clientId || !payload.sub) {
      throw new HttpError(401, 'INVALID_SESSION');
    }

    let assignment: Record<string, unknown> | undefined;
    try {
      assignment = await readAssignment(payload.sub);
    } catch {
      throw new HttpError(503, 'IDENTITY_ASSIGNMENT_UNAVAILABLE');
    }
    return assignedPrincipal({ ...assignment, subject: payload.sub }, payload.exp);
  };
}

function tokenVerifier(
  issuer: string,
  options: Pick<JWTVerifyOptions, 'algorithms' | 'audience'>,
  explicitJwks?: string,
): (authorization: string | undefined) => Promise<JWTPayload> {
  let loadingKeys: Promise<ReturnType<typeof createRemoteJWKSet>> | undefined;
  const issuerUrl = httpsAddress(issuer);
  if (issuerUrl.search) throw new HttpError(503, 'INVALID_SERVICE_CONFIGURATION');

  async function loadKeys(): Promise<ReturnType<typeof createRemoteJWKSet>> {
    if (explicitJwks)
      return createRemoteJWKSet(httpsAddress(explicitJwks), { timeoutDuration: 4000 });
    const configUrl = issuer.replace(/\/$/, '') + '/.well-known/openid-configuration';
    const response = await fetch(configUrl, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) throw new HttpError(503, 'IDENTITY_PROVIDER_UNAVAILABLE');
    const configuration = (await response.json()) as {
      readonly issuer?: unknown;
      readonly jwks_uri?: unknown;
    };
    if (configuration.issuer !== issuer || typeof configuration.jwks_uri !== 'string') {
      throw new HttpError(503, 'INVALID_IDENTITY_CONFIGURATION');
    }
    return createRemoteJWKSet(httpsAddress(configuration.jwks_uri), { timeoutDuration: 4000 });
  }

  return async (authorization) => {
    const token = extractToken(authorization);
    loadingKeys ??= loadKeys().catch((error: unknown) => {
      loadingKeys = undefined;
      throw error instanceof HttpError
        ? error
        : new HttpError(503, 'IDENTITY_PROVIDER_UNAVAILABLE');
    });
    const keys = await loadingKeys;
    try {
      const { payload } = await jwtVerify(token, keys, {
        ...options,
        issuer,
        requiredClaims: ['sub', 'iat', 'exp'],
      });
      return payload;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (error instanceof Error && (error.name === 'JWKSTimeout' || error instanceof TypeError)) {
        throw new HttpError(503, 'IDENTITY_PROVIDER_UNAVAILABLE');
      }
      throw new HttpError(401, 'INVALID_SESSION');
    }
  };
}

export function createDemoAuth(): {
  authenticate: Authenticate;
  issue: (role: Identity['role'], seat?: string) => Promise<{ token: string; identity: Identity }>;
} {
  const secret = randomBytes(32);
  return {
    async authenticate(authorization) {
      try {
        const { payload } = await jwtVerify(extractToken(authorization), secret, {
          issuer: demoIssuer,
          audience: demoIssuer,
          algorithms: ['HS256'],
        });
        return principal(payload);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(401, 'INVALID_SESSION');
      }
    },
    async issue(role, seat = '14A') {
      const identity = identitySchema.parse({
        subject: role === 'passenger' ? 'demo-seat-' + seat : 'demo-' + role,
        role,
        flightId: demoFlight,
        seat: role === 'passenger' ? seat : undefined,
        displayName:
          role === 'passenger'
            ? ({ '14A': 'Ana', '14B': 'Bruno' } as Record<string, string>)[seat]
            : undefined,
      });
      const token = await new SignJWT({
        openife_role: identity.role,
        openife_flight: identity.flightId,
        openife_seat: identity.seat,
        name: identity.displayName,
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(demoIssuer)
        .setAudience(demoIssuer)
        .setSubject(identity.subject)
        .setIssuedAt()
        .setExpirationTime('8h')
        .sign(secret);
      return { token, identity };
    },
  };
}
