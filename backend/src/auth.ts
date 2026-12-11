import { randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from 'jose';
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

function principal(payload: JWTPayload): Principal {
  const name = payload['name'];
  const identity = identitySchema.safeParse({
    subject: payload.sub,
    role: payload['openife_role'],
    flightId: payload['openife_flight'],
    seat: payload['openife_seat'],
    displayName: typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : undefined,
  });
  if (!identity.success || payload.exp === undefined)
    throw new HttpError(403, 'INVALID_FLIGHT_ASSIGNMENT');
  return { ...identity.data, expiresAt: payload.exp };
}

export function authorize(principal: Principal, allowed: readonly Identity['role'][]): void {
  if (!allowed.includes(principal.role)) throw new HttpError(403, 'ROLE_FORBIDDEN');
}

export function createOidcAuth(
  issuer: string,
  audience: string,
  explicitJwks?: string,
): Authenticate {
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
        issuer,
        audience,
        algorithms: ['RS256', 'ES256', 'PS256', 'EdDSA'],
        requiredClaims: ['sub', 'iat', 'exp'],
      });
      return principal(payload);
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
