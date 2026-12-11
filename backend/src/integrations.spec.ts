import { z } from 'zod';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FlightRecord, FlightResponse } from '../../packages/contracts/src/index.js';
import { createCognitoAuth, createOidcAuth } from './auth.js';
import { geminiAssistant } from './features/assistant.js';
import { mapOpenSkyResponse } from './features/open-sky.js';

const flight: FlightRecord = {
  id: 'TEST20',
  flightNumber: 'TE 20',
  origin: 'Madrid',
  destination: 'Paris',
  originCode: 'MAD',
  destinationCode: 'CDG',
  arrival: '12:00',
  departure: '10:00',
  originCoordinates: [-3.6, 40.4],
  destinationCoordinates: [2.4, 48.8],
  destinationGuide: {
    name: 'Paris',
    summary: 'Capital of France',
    timeZone: 'Europe/Paris',
    highlights: [],
  },
  callsign: 'TSG20',
  icao24: '414abc',
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('OpenIFE production integrations', () => {
  it('accepts only Cognito access tokens for its client and reads assignments from storage', async () => {
    const issuer = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_example';
    const clientId = 'cognito-client';
    const subject = 'cognito-user';
    const keys = await generateKeyPair('RS256');
    const publicKey = { ...(await exportJWK(keys.publicKey)), alg: 'RS256', kid: 'sample' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ keys: [publicKey] })),
    );
    const assignment = { role: 'passenger', flightId: 'OI318', seat: '14B', displayName: 'Ada' };
    const getAssignment = vi.fn<(userId: string) => Promise<Record<string, unknown> | undefined>>(
      async () => assignment,
    );
    const verify = createCognitoAuth(
      issuer,
      clientId,
      getAssignment,
      issuer + '/.well-known/jwks.json',
    );
    const sign = async (client: string, use: string, expiry = '5m', tokenIssuer = issuer) =>
      new SignJWT({ client_id: client, token_use: use, openife_role: 'admin', openife_seat: '1A' })
        .setIssuer(tokenIssuer)
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime(expiry)
        .setProtectedHeader({ alg: 'RS256', kid: 'sample' })
        .sign(keys.privateKey);

    const bearer = 'Bearer ' + (await sign(clientId, 'access'));
    await expect(verify(bearer)).resolves.toMatchObject({ subject, ...assignment });
    await expect(verify('Bearer ' + (await sign(clientId, 'id')))).rejects.toMatchObject({
      status: 401,
    });
    await expect(verify('Bearer ' + (await sign('wrong-client', 'access')))).rejects.toMatchObject({
      status: 401,
    });
    await expect(verify('Bearer ' + (await sign(clientId, 'access', '-1m')))).rejects.toMatchObject(
      { status: 401 },
    );
    await expect(
      verify('Bearer ' + (await sign(clientId, 'access', '5m', issuer + '/other'))),
    ).rejects.toMatchObject({ status: 401 });
    expect(getAssignment).toHaveBeenCalledExactlyOnceWith(subject);

    getAssignment.mockResolvedValueOnce(undefined);
    await expect(verify(bearer)).rejects.toMatchObject({
      status: 403,
      code: 'INVALID_FLIGHT_ASSIGNMENT',
    });
    getAssignment.mockResolvedValueOnce({ role: 'passenger', flightId: 'OI318' });
    await expect(verify(bearer)).rejects.toMatchObject({
      status: 403,
      code: 'INVALID_FLIGHT_ASSIGNMENT',
    });
    getAssignment.mockRejectedValueOnce(new Error('storage error'));
    await expect(verify(bearer)).rejects.toMatchObject({
      status: 503,
      code: 'IDENTITY_ASSIGNMENT_UNAVAILABLE',
    });
  });

  it('verifies JWKS signatures, audience and seat assignment', async () => {
    const issuer = 'https://auth.example.invalid';
    const keys = await generateKeyPair('ES256');
    const publicKey = { ...(await exportJWK(keys.publicKey)), alg: 'ES256', kid: 'sample' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (address: URL | string) => {
        if (String(address).endsWith('/.well-known/openid-configuration')) {
          return Response.json({ issuer, jwks_uri: issuer + '/jwks' });
        }
        if (String(address).endsWith('/jwks')) return Response.json({ keys: [publicKey] });
        return Response.json({}, { status: 404 });
      }),
    );
    const verify = createOidcAuth(issuer, 'openife');
    const sign = async (audience: string, seat?: string): Promise<string> =>
      new SignJWT({
        openife_role: 'passenger',
        openife_flight: 'OI318',
        openife_seat: seat,
      })
        .setAudience(audience)
        .setIssuer(issuer)
        .setSubject('passenger')
        .setIssuedAt()
        .setExpirationTime('5m')
        .setProtectedHeader({ alg: 'ES256', kid: 'sample' })
        .sign(keys.privateKey);

    await expect(verify('Bearer ' + (await sign('openife', '14A')))).resolves.toMatchObject({
      role: 'passenger',
      seat: '14A',
      flightId: 'OI318',
    });
    await expect(verify('Bearer ' + (await sign('other-audience', '14A')))).rejects.toMatchObject({
      status: 401,
    });
    await expect(verify('Bearer ' + (await sign('openife')))).rejects.toMatchObject({
      status: 403,
    });
  });

  it('uses the aircraft position timestamp, validates callsign, and converts speed from the OpenSky state vector', () => {
    const now = Math.floor(Date.now() / 1000);
    const state = [
      '414abc',
      'TSG20  ',
      'ES',
      now - 60,
      now,
      -5,
      42,
      10500,
      false,
      250,
      12,
      0,
      null,
      11000,
    ];
    expect(mapOpenSkyResponse({ states: [state] }, flight)).toEqual({
      flightNumber: 'TE 20',
      altitudeMeters: 11000,
      longitude: -5,
      latitude: 42,
      speedKph: 900,
      headingDegrees: 12,
      timestamp: new Date((now - 60) * 1000).toISOString(),
    });
    expect(
      mapOpenSkyResponse({ states: [state] }, { ...flight, callsign: 'TSG21' }),
    ).toBeUndefined();
    expect(mapOpenSkyResponse({ states: null }, flight)).toBeUndefined();
  });

  it('sends trusted flight context and a server-only key to Gemini', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'example-test-api-key');
    vi.stubEnv('GEMINI_SECRET_ARN', '');
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
    const spy = vi.fn(async (url: URL | string, request: RequestInit) => {
      expect(String(url)).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      );
      expect(new Headers(request.headers).get('x-goog-api-key')).toBe('example-test-api-key');
      const requestSchema = z.object({
        contents: z.array(z.object({ parts: z.array(z.object({ text: z.string() })) })),
      });
      const body = requestSchema.parse(JSON.parse(String(request.body)));
      expect(JSON.parse(body.contents[0].parts[0].text)).toMatchObject({
        question: 'Where are we going?',
        context: { flight: { id: 'TEST20' } },
      });
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: 'Internal', thought: true }, { text: 'The destination is Paris.' }],
            },
          },
        ],
      });
    });
    vi.stubGlobal('fetch', spy);
    const { destinationGuide, icao24, callsign, ...snapshot } = flight;
    const context: FlightResponse = {
      flight: {
        ...snapshot,
        altitude: null,
        coordinates: null,
        eta: null,
        speed: null,
        outsideTemperature: null,
        progress: null,
        updatedAt: null,
      },
      destination: destinationGuide,
      telemetry: null,
      telemetrySource: 'unavailable',
    };
    await expect(
      geminiAssistant({ question: 'Where are we going?', locale: 'EN' }, context),
    ).resolves.toEqual({ answer: 'The destination is Paris.', source: 'gemini' });
    expect(spy).toHaveBeenCalledOnce();
  });
});
