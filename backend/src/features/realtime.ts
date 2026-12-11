import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { RealtimeTicket, SignalEvent } from '../../../packages/contracts/src/index.js';
import { signalRequestSchema } from '../../../packages/contracts/src/index.js';
import type { Principal } from '../auth.js';
import { HttpError, parseJson, validate } from '../errors.js';
import { readSecret } from '../storage/secrets.js';
import type { Key, Store } from '../storage/store.js';

type TicketIdentity = {
  readonly flightId: string;
  readonly seat: string;
  readonly sessionExpiresAt: number;
};
type SeatConnection = TicketIdentity & { readonly id: string };
export type SocketSender = (id: string, value: unknown) => Promise<void>;
type IceServers = RealtimeTicket['iceServers'];

function ticketKey(ticket: string): Key {
  return { pk: 'REALTIME', sk: 'TICKET#' + createHash('sha256').update(ticket).digest('hex') };
}
function connectionKey(connectionId: string): Key {
  return { pk: 'REALTIME', sk: 'CONNECTION#' + connectionId };
}
function seatKey(identity: TicketIdentity): Key {
  return { pk: 'FLIGHT#' + identity.flightId, sk: 'CONNECTION#' + identity.seat };
}
function epoch(): number {
  return Math.floor(Date.now() / 1000);
}

export async function limit(
  store: Store,
  identity: Principal,
  action: string,
  maximum: number,
): Promise<void> {
  const bucket = Math.floor(epoch() / 60) * 60;
  const subject = createHash('sha256').update(identity.subject).digest('hex');
  const key = { pk: 'LIMIT#' + subject, sk: action + '#' + bucket };
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await store.get<number>(key);
    if ((current?.value ?? 0) >= maximum) throw new HttpError(429, 'RATE_LIMITED');
    if (await store.put(key, (current?.value ?? 0) + 1, current?.revision ?? null, bucket + 120))
      return;
  }
  throw new HttpError(429, 'RATE_LIMITED');
}

export async function configureIce(demo: boolean, identity: Principal): Promise<IceServers> {
  if (demo) return [];
  const stun = (process.env['STUN_URLS'] ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  const turn = (process.env['TURN_URLS'] ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  if (
    stun.some((url) => !/^stuns?:[^ ]+$/.test(url)) ||
    turn.some((url) => !/^turns?:[^ ]+$/.test(url))
  ) {
    throw new HttpError(503, 'INVALID_ICE_CONFIGURATION');
  }
  const servers: IceServers = stun.length ? [{ urls: stun }] : [];
  if (!turn.length) return servers;
  const arn = process.env['TURN_SECRET_ARN'];
  if (!arn) throw new HttpError(503, 'TURN_NOT_CONFIGURED');
  const secret = await readSecret(arn, 'TURN_SECRET');
  const subject = createHash('sha256').update(identity.subject).digest('hex').slice(0, 20);
  const username = Math.min(identity.expiresAt, epoch() + 7200) + ':' + subject;
  return [
    ...servers,
    {
      urls: turn,
      username,
      credential: createHmac('sha1', secret).update(username).digest('base64'),
    },
  ];
}

export class Realtime {
  constructor(private readonly store: Store) {}

  async ticket(identity: Principal, iceServers: IceServers): Promise<RealtimeTicket> {
    if (!identity.seat) throw new HttpError(403, 'SEAT_FORBIDDEN');
    const ticket = randomBytes(32).toString('base64url');
    const expiresAt = Math.min(epoch() + 60, identity.expiresAt);
    const claims: TicketIdentity = {
      flightId: identity.flightId,
      seat: identity.seat,
      sessionExpiresAt: identity.expiresAt,
    };
    const issued = await this.store.put(ticketKey(ticket), claims, null, expiresAt);
    if (!issued) throw new HttpError(503, 'TICKET_UNAVAILABLE');
    return { ticket, expiresAt: new Date(expiresAt * 1000).toISOString(), iceServers };
  }

  async connect(connectionId: string, rawTicket?: string): Promise<void> {
    if (!rawTicket || !/^[a-zA-Z0-9_-]{43}$/.test(rawTicket))
      throw new HttpError(401, 'TICKET_REQUIRED');
    const ticket = await this.store.take<TicketIdentity>(ticketKey(rawTicket));
    if (!ticket) throw new HttpError(401, 'TICKET_INVALID');
    const expiresAt = Math.min(epoch() + 7200, ticket.value.sessionExpiresAt);
    if (expiresAt <= epoch()) throw new HttpError(401, 'TICKET_INVALID');
    await this.store.put(connectionKey(connectionId), ticket.value, undefined, expiresAt);
    await this.store.put(
      seatKey(ticket.value),
      { ...ticket.value, id: connectionId },
      undefined,
      expiresAt,
    );
  }

  async disconnect(connectionId: string): Promise<void> {
    const connection = await this.store.take<TicketIdentity>(connectionKey(connectionId));
    if (!connection) return;
    const target = seatKey(connection.value);
    const seat = await this.store.get<SeatConnection>(target);
    if (seat?.value.id === connectionId) await this.store.remove(target, seat.revision);
  }

  async signal(connectionId: string, body: string | undefined, send: SocketSender): Promise<void> {
    if (body && Buffer.byteLength(body, 'utf8') > 32768)
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE');
    const connection = await this.store.get<TicketIdentity>(connectionKey(connectionId));
    if (!connection) throw new HttpError(401, 'SOCKET_SESSION_EXPIRED');
    const sender = await this.store.get<SeatConnection>(seatKey(connection.value));
    if (sender?.value.id !== connectionId) throw new HttpError(409, 'SOCKET_SESSION_REPLACED');
    const message = parseJson(body);
    if (
      typeof message === 'object' &&
      message !== null &&
      'action' in message &&
      message.action === 'ping'
    ) {
      await send(connectionId, { type: 'pong' });
      return;
    }
    const request = validate(signalRequestSchema, message);
    if (request.to === sender.value.seat) throw new HttpError(422, 'SELF_CONNECTION');
    const target = await this.store.get<SeatConnection>(
      seatKey({ ...sender.value, seat: request.to }),
    );
    if (!target) throw new HttpError(409, 'PEER_OFFLINE');
    const event: SignalEvent = {
      type: 'signal',
      from: sender.value.seat,
      to: request.to,
      signal: request.signal,
      ...(request.sessionId ? { sessionId: request.sessionId } : {}),
    };
    await send(target.value.id, event);
  }
}
